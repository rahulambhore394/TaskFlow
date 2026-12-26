import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";
import App from "../../App.jsx";
import { ApiError } from "../../utils/errors.js";

const mockWorkspaceService = {
  listWorkspaces: vi.fn(),
  getWorkspace: vi.fn(),
  createWorkspace: vi.fn(),
  updateWorkspace: vi.fn(),
  archiveWorkspace: vi.fn(),
  listWorkspaceMembers: vi.fn(),
  updateWorkspaceMemberRole: vi.fn(),
  removeWorkspaceMember: vi.fn(),
  createWorkspaceInvitation: vi.fn(),
  revokeWorkspaceInvitation: vi.fn(),
  getInvitationDetails: vi.fn(),
  acceptInvitation: vi.fn(),
};

vi.mock("../../services/workspace.service.js", () => ({
  listWorkspaces: (...args) => mockWorkspaceService.listWorkspaces(...args),
  getWorkspace: (...args) => mockWorkspaceService.getWorkspace(...args),
  createWorkspace: (...args) => mockWorkspaceService.createWorkspace(...args),
  updateWorkspace: (...args) => mockWorkspaceService.updateWorkspace(...args),
  archiveWorkspace: (...args) => mockWorkspaceService.archiveWorkspace(...args),
  listWorkspaceMembers: (...args) => mockWorkspaceService.listWorkspaceMembers(...args),
  updateWorkspaceMemberRole: (...args) =>
    mockWorkspaceService.updateWorkspaceMemberRole(...args),
  removeWorkspaceMember: (...args) => mockWorkspaceService.removeWorkspaceMember(...args),
  createWorkspaceInvitation: (...args) =>
    mockWorkspaceService.createWorkspaceInvitation(...args),
  revokeWorkspaceInvitation: (...args) =>
    mockWorkspaceService.revokeWorkspaceInvitation(...args),
  getInvitationDetails: (...args) => mockWorkspaceService.getInvitationDetails(...args),
  acceptInvitation: (...args) => mockWorkspaceService.acceptInvitation(...args),
}));

const adminUser = { id: "64b000000000000000000011", name: "Admin User", email: "admin@example.com" };
const memberUser = { id: "64b000000000000000000013", name: "Member User", email: "member@example.com" };
const ws1 = { id: "64b000000000000000000021", name: "Alpha Org", slug: "alpha-org", description: "First workspace", owner: adminUser };
const ws2 = { id: "64b000000000000000000022", name: "Beta Org", slug: "beta-org", description: "Second workspace", owner: adminUser };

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

describe("Workspace management", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWorkspaceService.listWorkspaces.mockResolvedValue([ws1, ws2]);
    mockWorkspaceService.getWorkspace.mockImplementation(async (id) =>
      id === ws2.id ? ws2 : ws1,
    );
    mockWorkspaceService.listWorkspaceMembers.mockResolvedValue([
      { id: "m1", workspaceId: ws1.id, user: adminUser, role: "ADMIN", status: "ACTIVE" },
      { id: "m2", workspaceId: ws1.id, user: memberUser, role: "MEMBER", status: "ACTIVE" },
    ]);
  });

  test("lists workspaces, switches between them without stale data, and creates a new workspace", async () => {
    mockWorkspaceService.createWorkspace.mockResolvedValue({
      workspace: { id: "64b000000000000000000023", name: "Gamma Org", slug: "gamma-org", description: "New", owner: adminUser },
      membership: { id: "m3", role: "ADMIN" },
    });

    renderAt("/workspaces");

    expect(await screen.findByText("Alpha Org")).toBeInTheDocument();
    expect(screen.getByText("Beta Org")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /New workspace/i }));
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));
    expect(await screen.findByText("Workspace name is required.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Workspace name/i), {
      target: { value: "Gamma Org" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));

    await waitFor(() => {
      expect(mockWorkspaceService.createWorkspace).toHaveBeenCalledWith({
        name: "Gamma Org",
        description: "",
      });
    });
    expect(await screen.findByRole("heading", { name: "Gamma Org" })).toBeInTheDocument();

    // Switch via sidebar switcher to Beta Org
    fireEvent.click(screen.getByRole("button", { name: "Switch workspace" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Beta Org" }));

    expect(await screen.findByRole("heading", { name: "Beta Org" })).toBeInTheDocument();
    expect(mockWorkspaceService.getWorkspace).toHaveBeenCalledWith(ws2.id);
  });

  test("renders empty and error states on workspaces list", async () => {
    mockWorkspaceService.listWorkspaces.mockResolvedValueOnce([]);
    const { unmount } = renderAt("/workspaces");
    expect(await screen.findByText("No workspaces yet")).toBeInTheDocument();
    unmount();

    mockWorkspaceService.listWorkspaces.mockRejectedValueOnce(
      new ApiError("Unable to load workspaces.", { status: 500 }),
    );
    renderAt("/workspaces");
    expect(await screen.findByText("Unable to load workspaces")).toBeInTheDocument();
  });

  test("manages workspace members respecting last-ADMIN/owner rules and MEMBER permissions", async () => {
    mockWorkspaceService.updateWorkspaceMemberRole.mockResolvedValue({
      id: "m2",
      role: "MANAGER",
    });
    mockWorkspaceService.removeWorkspaceMember.mockResolvedValue({ success: true });

    const { unmount } = renderAt(`/workspaces/${ws1.id}/members`, adminUser);

    expect(await screen.findByText("Last Admin")).toBeInTheDocument();
    const roleSelect = screen.getByLabelText("Role for Member User");
    fireEvent.change(roleSelect, { target: { value: "MANAGER" } });
    await waitFor(() => {
      expect(mockWorkspaceService.updateWorkspaceMemberRole).toHaveBeenCalledWith(
        ws1.id,
        "m2",
        "MANAGER",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Remove Member User" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(mockWorkspaceService.removeWorkspaceMember).toHaveBeenCalledWith(
        ws1.id,
        "m2",
      );
    });
    unmount();

    // MEMBER cannot invite or change roles
    renderAt(`/workspaces/${ws1.id}/members`, memberUser);
    expect(await screen.findByText("Admin User")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Invite member/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Role for Admin User")).not.toBeInTheDocument();
  });

  test("supports invitation creation with dev-only token label and session-local revocation", async () => {
    const invId = "64b000000000000000000099";
    mockWorkspaceService.createWorkspaceInvitation.mockResolvedValue({
      invitation: {
        id: invId,
        email: "new@example.com",
        role: "MEMBER",
        invitedBy: adminUser.id,
        expiresAt: "2027-01-02T00:00:00.000Z",
      },
      emailDeliveryConfigured: false,
      invitationToken: "a".repeat(43),
    });
    mockWorkspaceService.revokeWorkspaceInvitation.mockResolvedValue({
      id: invId,
      revokedAt: "2026-12-26T09:00:00.000Z",
    });

    renderAt(`/workspaces/${ws1.id}/members`, adminUser);
    fireEvent.click(await screen.findByRole("button", { name: /Invite member/i }));

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "new@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create invitation" }));

    expect(await screen.findByText("Development-only token")).toBeInTheDocument();
    expect(screen.getByText(/emailDeliveryConfigured: false/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    // Revoke session-created invitation
    fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
    fireEvent.click(screen.getByRole("button", { name: "Revoke invitation" }));

    await waitFor(() => {
      expect(mockWorkspaceService.revokeWorkspaceInvitation).toHaveBeenCalledWith(
        ws1.id,
        invId,
      );
    });
    expect(await screen.findByText("Revoked")).toBeInTheDocument();
  });

  test("accepts an invitation on /invitations/:token", async () => {
    const token = "b".repeat(43);
    mockWorkspaceService.getInvitationDetails.mockResolvedValue({
      workspace: { id: ws1.id, name: ws1.name, slug: ws1.slug },
      role: "MEMBER",
      expiresAt: "2027-01-02T00:00:00.000Z",
    });
    mockWorkspaceService.acceptInvitation.mockResolvedValue({
      membership: { id: "m9", workspaceId: ws1.id, role: "MEMBER" },
    });

    renderAt(`/invitations/${token}`, memberUser);
    expect(await screen.findByRole("heading", { name: "Join Alpha Org" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    await waitFor(() => {
      expect(mockWorkspaceService.acceptInvitation).toHaveBeenCalledWith(token);
    });
    expect(await screen.findByRole("heading", { name: "Alpha Org" })).toBeInTheDocument();
  });
});
