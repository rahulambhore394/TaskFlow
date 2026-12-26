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
  getProject: vi.fn(),
  listProjectMembers: vi.fn(),
};

const mockTaskService = {
  listTasks: vi.fn(),
  getTask: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  updateTaskStatus: vi.fn(),
  assignTask: vi.fn(),
  deleteTask: vi.fn(),
  getMyTasks: vi.fn(),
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
  listProjects: vi.fn(),
  getProject: (...args) => mockProjectService.getProject(...args),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  archiveProject: vi.fn(),
  listProjectMembers: (...args) => mockProjectService.listProjectMembers(...args),
  addProjectMember: vi.fn(),
  updateProjectMemberRole: vi.fn(),
  removeProjectMember: vi.fn(),
}));

vi.mock("../../services/task.service.js", () => ({
  listTasks: (...args) => mockTaskService.listTasks(...args),
  getTask: (...args) => mockTaskService.getTask(...args),
  createTask: (...args) => mockTaskService.createTask(...args),
  updateTask: (...args) => mockTaskService.updateTask(...args),
  updateTaskStatus: (...args) => mockTaskService.updateTaskStatus(...args),
  assignTask: (...args) => mockTaskService.assignTask(...args),
  deleteTask: (...args) => mockTaskService.deleteTask(...args),
  getMyTasks: (...args) => mockTaskService.getMyTasks(...args),
}));

const adminUser = { id: "64b000000000000000000011", name: "Admin User", email: "admin@example.com" };
const memberUser = { id: "64b000000000000000000013", name: "Member User", email: "member@example.com" };
const wsId = "64b000000000000000000021";
const projectId = "64b000000000000000000031";

const activeProject = {
  id: projectId,
  name: "Launch Website",
  workspaceId: wsId,
  owner: adminUser,
  status: "ACTIVE",
};

const todoTask = {
  id: "64b000000000000000000101",
  title: "Write launch copy",
  description: "Draft landing page headline",
  workspaceId: wsId,
  projectId,
  status: "TODO",
  priority: "HIGH",
  assignedTo: memberUser,
  createdBy: adminUser,
  startDate: "2026-12-20T00:00:00.000Z",
  dueDate: "2027-01-10T00:00:00.000Z",
  createdAt: "2026-12-20T10:00:00.000Z",
  updatedAt: "2026-12-21T10:00:00.000Z",
};

const inProgressTask = {
  id: "64b000000000000000000102",
  title: "Build hero section",
  description: "Responsive layout",
  workspaceId: wsId,
  projectId,
  status: "IN_PROGRESS",
  priority: "MEDIUM",
  assignedTo: adminUser,
  createdBy: adminUser,
  startDate: null,
  dueDate: null,
  createdAt: "2026-12-21T10:00:00.000Z",
  updatedAt: "2026-12-22T10:00:00.000Z",
};

const completedTask = {
  id: "64b000000000000000000103",
  title: "Finalize palette",
  description: "Light theme tokens",
  workspaceId: wsId,
  projectId,
  status: "COMPLETED",
  priority: "LOW",
  assignedTo: null,
  createdBy: adminUser,
  startDate: null,
  dueDate: null,
  completedAt: "2026-12-23T12:00:00.000Z",
  createdAt: "2026-12-20T10:00:00.000Z",
  updatedAt: "2026-12-23T12:00:00.000Z",
};

function renderAt(path, user = adminUser) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
  const authService = {
    bootstrapCsrf: vi.fn(async () => "csrf"),
    getCurrentUser: vi.fn(async () => user),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(async () => {}),
    refreshSession: vi.fn(),
  };
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App authService={authService} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, invalidateSpy, queryClient };
}

describe("Task management UI", () => {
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
    mockProjectService.getProject.mockResolvedValue(activeProject);
    mockProjectService.listProjectMembers.mockResolvedValue([
      { id: "pm1", projectId, workspaceId: wsId, user: adminUser, role: "PROJECT_ADMIN", status: "ACTIVE" },
      { id: "pm2", projectId, workspaceId: wsId, user: memberUser, role: "PROJECT_MEMBER", status: "ACTIVE" },
    ]);
    mockTaskService.listTasks.mockResolvedValue({
      tasks: [todoTask, inProgressTask, completedTask],
      pagination: { page: 1, limit: 30, total: 3, totalPages: 1 },
    });
    mockTaskService.getTask.mockImplementation(async (_w, _p, id) => {
      return [todoTask, inProgressTask, completedTask].find((t) => t.id === id) ?? null;
    });
  });

  test("renders tasks across TODO, IN_PROGRESS, and COMPLETED columns", async () => {
    renderAt(`/workspaces/${wsId}/projects/${projectId}/tasks`);

    expect(await screen.findByText("Write launch copy")).toBeInTheDocument();
    expect(screen.getByText("Build hero section")).toBeInTheDocument();
    expect(screen.getByText("Finalize palette")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "To Do column" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "In Progress column" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Completed column" })).toBeInTheDocument();
  });

  test("validates and creates a task using strict create payload plus priority/assignee follow-ups", async () => {
    const createdId = "64b000000000000000000199";
    mockTaskService.createTask.mockResolvedValue({
      ...todoTask,
      id: createdId,
      title: "Ship beta",
      priority: "MEDIUM",
      assignedTo: null,
    });
    mockTaskService.updateTask.mockResolvedValue({
      ...todoTask,
      id: createdId,
      priority: "HIGH",
    });
    mockTaskService.assignTask.mockResolvedValue({
      ...todoTask,
      id: createdId,
      assignedTo: memberUser,
    });

    const { invalidateSpy } = renderAt(`/workspaces/${wsId}/projects/${projectId}/tasks`);

    fireEvent.click(await screen.findByRole("button", { name: /New task/i }));
    fireEvent.click(screen.getByRole("button", { name: "Create task" }));
    expect(await screen.findByText("Task title is required.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Title/i), {
      target: { value: "Ship beta" },
    });
    fireEvent.change(screen.getByLabelText(/^Start date/i), {
      target: { value: "2027-02-01" },
    });
    fireEvent.change(screen.getByLabelText(/^Due date/i), {
      target: { value: "2027-01-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create task" }));
    expect(
      await screen.findByText("Due date must not precede start date."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Due date/i), {
      target: { value: "2027-02-15" },
    });
    fireEvent.change(screen.getByLabelText(/^Priority/i), {
      target: { value: "HIGH" },
    });
    fireEvent.change(screen.getByLabelText(/^Assignee/i), {
      target: { value: memberUser.id },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() => {
      expect(mockTaskService.createTask).toHaveBeenCalledWith(wsId, projectId, {
        title: "Ship beta",
        description: "",
        startDate: "2027-02-01",
        dueDate: "2027-02-15",
      });
    });
    expect(mockTaskService.updateTask).toHaveBeenCalledWith(
      wsId,
      projectId,
      createdId,
      { priority: "HIGH" },
    );
    expect(mockTaskService.assignTask).toHaveBeenCalledWith(
      wsId,
      projectId,
      createdId,
      memberUser.id,
    );
    expect(invalidateSpy).toHaveBeenCalled();
  });

  test("edits, updates status, reassigns, and soft-deletes a task with confirmation", async () => {
    mockTaskService.updateTaskStatus.mockResolvedValue({
      ...todoTask,
      status: "IN_PROGRESS",
    });
    mockTaskService.updateTask.mockResolvedValue({
      ...todoTask,
      title: "Updated launch copy",
    });
    mockTaskService.assignTask.mockResolvedValue({
      ...todoTask,
      assignedTo: adminUser,
    });
    mockTaskService.deleteTask.mockResolvedValue({ success: true });

    const { invalidateSpy } = renderAt(`/workspaces/${wsId}/projects/${projectId}/tasks`);

    const statusSelect = await screen.findByLabelText("Change status for Write launch copy");
    fireEvent.change(statusSelect, { target: { value: "IN_PROGRESS" } });
    await waitFor(() => {
      expect(mockTaskService.updateTaskStatus).toHaveBeenCalledWith(
        wsId,
        projectId,
        todoTask.id,
        "IN_PROGRESS",
      );
    });

    // Open detail modal
    fireEvent.click(screen.getByRole("button", { name: /Write launch copy/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    // Reassign inside detail modal
    fireEvent.change(screen.getByLabelText("Assignee"), {
      target: { value: adminUser.id },
    });
    await waitFor(() => {
      expect(mockTaskService.assignTask).toHaveBeenCalledWith(
        wsId,
        projectId,
        todoTask.id,
        adminUser.id,
      );
    });

    // Edit task
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText(/^Title/i), {
      target: { value: "Updated launch copy" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(mockTaskService.updateTask).toHaveBeenCalledWith(
        wsId,
        projectId,
        todoTask.id,
        expect.objectContaining({ title: "Updated launch copy" }),
      );
    });

    // Delete with confirmation
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete task" }));
    await waitFor(() => {
      expect(mockTaskService.deleteTask).toHaveBeenCalledWith(
        wsId,
        projectId,
        todoTask.id,
      );
    });
    expect(invalidateSpy).toHaveBeenCalled();
  });

  test("enforces server-driven filters, search, sorting, and pagination", async () => {
    mockTaskService.listTasks.mockResolvedValue({
      tasks: [todoTask],
      pagination: { page: 1, limit: 30, total: 60, totalPages: 2 },
    });

    renderAt(`/workspaces/${wsId}/projects/${projectId}/tasks`);
    expect(await screen.findByText("Write launch copy")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter by priority"), {
      target: { value: "HIGH" },
    });
    await waitFor(() => {
      expect(mockTaskService.listTasks).toHaveBeenCalledWith(
        wsId,
        projectId,
        expect.objectContaining({ priority: "HIGH", page: 1 }),
      );
    });

    fireEvent.change(screen.getByLabelText("Search tasks"), {
      target: { value: "launch" },
    });
    await waitFor(() => {
      expect(mockTaskService.listTasks).toHaveBeenCalledWith(
        wsId,
        projectId,
        expect.objectContaining({ search: "launch", priority: "HIGH" }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(mockTaskService.listTasks).toHaveBeenCalledWith(
        wsId,
        projectId,
        expect.objectContaining({ page: 2 }),
      );
    });
  });

  test("applies MEMBER permissions: own assigned task status allowed, management hidden", async () => {
    renderAt(`/workspaces/${wsId}/projects/${projectId}/tasks`, memberUser);

    expect(await screen.findByText("Write launch copy")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New task/i })).not.toBeInTheDocument();

    // Assigned to memberUser -> can change status
    expect(
      screen.getByLabelText("Change status for Write launch copy"),
    ).toBeInTheDocument();
    // Assigned to adminUser -> cannot change status
    expect(
      screen.queryByLabelText("Change status for Build hero section"),
    ).not.toBeInTheDocument();
  });

  test("keeps archived projects read-only and skips task list requests", async () => {
    mockProjectService.getProject.mockResolvedValue({
      ...activeProject,
      status: "ARCHIVED",
    });

    renderAt(`/workspaces/${wsId}/projects/${projectId}/tasks`);

    expect(await screen.findByText(/Archived project — read-only/i)).toBeInTheDocument();
    expect(mockTaskService.listTasks).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /New task/i })).not.toBeInTheDocument();
  });

  test("handles empty and error states on project tasks and renders My Tasks page", async () => {
    mockTaskService.listTasks.mockResolvedValueOnce({
      tasks: [],
      pagination: { page: 1, limit: 30, total: 0, totalPages: 0 },
    });
    const { unmount } = renderAt(`/workspaces/${wsId}/projects/${projectId}/tasks`);
    expect(await screen.findByText("No tasks yet")).toBeInTheDocument();
    unmount();

    mockTaskService.listTasks.mockRejectedValueOnce(
      new ApiError("Failed to fetch tasks.", { status: 500 }),
    );
    const second = renderAt(`/workspaces/${wsId}/projects/${projectId}/tasks`);
    expect(await screen.findByText("Unable to load tasks")).toBeInTheDocument();
    second.unmount();

    mockTaskService.getMyTasks.mockResolvedValue({
      summary: { total: 1, todo: 1, inProgress: 0, completed: 0, overdue: 0, dueToday: 0, upcoming: 1 },
      tasks: [todoTask],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    renderAt(`/workspaces/${wsId}/my-tasks`, memberUser);
    expect(await screen.findByRole("heading", { name: "My Tasks" })).toBeInTheDocument();
    expect(await screen.findByText("Write launch copy")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Overdue/i }));
    await waitFor(() => {
      expect(mockTaskService.getMyTasks).toHaveBeenCalledWith(wsId, {
        section: "overdue",
        page: 1,
        limit: 20,
      });
    });
  });
});
