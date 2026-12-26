import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";
import App from "../../App.jsx";
import { ApiError } from "../../utils/errors.js";

const mockWorkspaceService = {
  listWorkspaces: vi.fn(),
  getWorkspace: vi.fn(),
  listWorkspaceMembers: vi.fn(),
};

const mockProjectService = {
  listProjects: vi.fn(),
  getProject: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  archiveProject: vi.fn(),
  listProjectMembers: vi.fn(),
  addProjectMember: vi.fn(),
  updateProjectMemberRole: vi.fn(),
  removeProjectMember: vi.fn(),
};

vi.mock("../../services/workspace.service.js", () => ({
  listWorkspaces: (...args) => mockWorkspaceService.listWorkspaces(...args),
  getWorkspace: (...args) => mockWorkspaceService.getWorkspace(...args),
  listWorkspaceMembers: (...args) => mockWorkspaceService.listWorkspaceMembers(...args),
  createWorkspace: vi.fn(),
  updateWorkspace: vi.fn(),
  archiveWorkspace: vi.fn(),
  updateWorkspaceMemberRole: vi.fn(),
  removeWorkspaceMember: vi.fn(),
  createWorkspaceInvitation: vi.fn(),
  revokeWorkspaceInvitation: vi.fn(),
  getInvitationDetails: vi.fn(),
  acceptInvitation: vi.fn(),
}));

vi.mock("../../services/project.service.js", () => ({
  listProjects: (...args) => mockProjectService.listProjects(...args),
  getProject: (...args) => mockProjectService.getProject(...args),
  createProject: (...args) => mockProjectService.createProject(...args),
  updateProject: (...args) => mockProjectService.updateProject(...args),
  archiveProject: (...args) => mockProjectService.archiveProject(...args),
  listProjectMembers: (...args) => mockProjectService.listProjectMembers(...args),
  addProjectMember: (...args) => mockProjectService.addProjectMember(...args),
  updateProjectMemberRole: (...args) =>
    mockProjectService.updateProjectMemberRole(...args),
  removeProjectMember: (...args) => mockProjectService.removeProjectMember(...args),
}));

const adminUser = { id: "64b000000000000000000011", name: "Admin User", email: "admin@example.com" };
const memberUser = { id: "64b000000000000000000013", name: "Member User", email: "member@example.com" };
const wsId = "64b000000000000000000021";
const activeProject = {
  id: "64b000000000000000000031",
  name: "Launch Website",
  description: "Public marketing site",
  workspaceId: wsId,
  owner: adminUser,
  status: "ACTIVE",
  startDate: "2026-12-01T00:00:00.000Z",
  dueDate: "2027-01-15T00:00:00.000Z",
};
const archivedProject = {
  id: "64b000000000000000000032",
  name: "Legacy Portal",
  description: "Old app",
  workspaceId: wsId,
  owner: adminUser,
  status: "ARCHIVED",
  startDate: null,
  dueDate: null,
};

function renderAt(path, user = adminUser) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const authService = {
    bootstrapCsrf: vi.fn(async () => "csrf"),
    getCurrentUser: vi.fn(async () => user),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(async () => {}),
    refreshSession: vi.fn(),
  };
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App authService={authService} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Project management", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWorkspaceService.listWorkspaces.mockResolvedValue([
      { id: wsId, name: "Alpha Org", slug: "alpha-org" },
    ]);
    mockWorkspaceService.getWorkspace.mockResolvedValue({
      id: wsId,
      name: "Alpha Org",
      slug: "alpha-org",
    });
    mockWorkspaceService.listWorkspaceMembers.mockResolvedValue([
      { id: "wm1", workspaceId: wsId, user: adminUser, role: "ADMIN", status: "ACTIVE" },
      { id: "wm2", workspaceId: wsId, user: memberUser, role: "MEMBER", status: "ACTIVE" },
    ]);
    mockProjectService.listProjects.mockResolvedValue({
      projects: [activeProject],
      pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });
    mockProjectService.listProjectMembers.mockResolvedValue([
      { id: "pm1", projectId: activeProject.id, user: adminUser, role: "PROJECT_ADMIN", status: "ACTIVE" },
    ]);
  });

  test("lists projects, filters by status including ARCHIVED, and handles errors", async () => {
    renderAt(`/workspaces/${wsId}/projects`);

    expect(await screen.findByText("Launch Website")).toBeInTheDocument();

    mockProjectService.listProjects.mockResolvedValueOnce({
      projects: [archivedProject],
      pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });
    fireEvent.change(screen.getByLabelText("Filter by project status"), {
      target: { value: "ARCHIVED" },
    });

    await waitFor(() => {
      expect(mockProjectService.listProjects).toHaveBeenCalledWith(
        wsId,
        expect.objectContaining({ status: "ARCHIVED" }),
      );
    });
    expect(await screen.findByText("Legacy Portal")).toBeInTheDocument();

    mockProjectService.listProjects.mockRejectedValueOnce(
      new ApiError("Project list failed.", { status: 500 }),
    );
    fireEvent.change(screen.getByLabelText("Filter by project status"), {
      target: { value: "PLANNING" },
    });
    expect(await screen.findByText("Unable to load projects")).toBeInTheDocument();
  });

  test("creates a project with validation and restricts MEMBER from creating", async () => {
    mockProjectService.createProject.mockResolvedValue({
      project: { ...activeProject, id: "64b000000000000000000033", name: "Mobile App", status: "PLANNING" },
    });
    mockProjectService.getProject.mockResolvedValue({
      ...activeProject,
      id: "64b000000000000000000033",
      name: "Mobile App",
      status: "PLANNING",
    });

    const { unmount } = renderAt(`/workspaces/${wsId}/projects/new`, adminUser);

    fireEvent.click(await screen.findByRole("button", { name: "Create project" }));
    expect(await screen.findByText("Project name is required.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Project name/i), {
      target: { value: "Mobile App" },
    });
    fireEvent.change(screen.getByLabelText(/Start date/i), {
      target: { value: "2027-02-01" },
    });
    fireEvent.change(screen.getByLabelText(/Due date/i), {
      target: { value: "2027-01-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(
      await screen.findByText("Due date must not precede start date."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Due date/i), {
      target: { value: "2027-03-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));

    await waitFor(() => {
      expect(mockProjectService.createProject).toHaveBeenCalledWith(wsId, {
        name: "Mobile App",
        description: "",
        startDate: "2027-02-01",
        dueDate: "2027-03-01",
      });
    });
    unmount();

    renderAt(`/workspaces/${wsId}/projects/new`, memberUser);
    expect(await screen.findByText("Permission required")).toBeInTheDocument();
  });

  test("edits, archives, and manages members on an active project", async () => {
    mockProjectService.getProject.mockResolvedValue(activeProject);
    mockProjectService.updateProject.mockResolvedValue({
      ...activeProject,
      name: "Launch Website v2",
      status: "COMPLETED",
    });
    mockProjectService.archiveProject.mockResolvedValue(archivedProject);
    mockProjectService.addProjectMember.mockResolvedValue({
      id: "pm2",
      projectId: activeProject.id,
      user: memberUser,
      role: "PROJECT_MEMBER",
      status: "ACTIVE",
    });

    renderAt(`/workspaces/${wsId}/projects/${activeProject.id}`, adminUser);
    expect(await screen.findByRole("heading", { name: "Launch Website" })).toBeInTheDocument();

    // Edit project
    fireEvent.click(screen.getByRole("button", { name: /Edit project/i }));
    fireEvent.change(screen.getByLabelText(/Project name/i), {
      target: { value: "Launch Website v2" },
    });
    fireEvent.change(screen.getByLabelText(/^Status/i), {
      target: { value: "COMPLETED" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(mockProjectService.updateProject).toHaveBeenCalledWith(
        wsId,
        activeProject.id,
        expect.objectContaining({ name: "Launch Website v2", status: "COMPLETED" }),
      );
    });

    // Add member
    fireEvent.click(screen.getByRole("button", { name: /Add member/i }));
    fireEvent.change(screen.getByLabelText(/Workspace member/i), {
      target: { value: memberUser.id },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Add member" }).at(-1));
    await waitFor(() => {
      expect(mockProjectService.addProjectMember).toHaveBeenCalledWith(
        wsId,
        activeProject.id,
        { userId: memberUser.id, role: "PROJECT_MEMBER" },
      );
    });

    // Archive project
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    fireEvent.click(screen.getByRole("button", { name: "Archive project" }));
    await waitFor(() => {
      expect(mockProjectService.archiveProject).toHaveBeenCalledWith(
        wsId,
        activeProject.id,
      );
    });
  });

  test("renders archived projects as read-only without edit, archive, or member mutation controls", async () => {
    mockProjectService.getProject.mockResolvedValue(archivedProject);

    renderAt(`/workspaces/${wsId}/projects/${archivedProject.id}`, adminUser);

    expect(await screen.findByText(/archived and read-only/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit project/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add member/i })).not.toBeInTheDocument();
  });
});
