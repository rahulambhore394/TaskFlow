import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";
import App from "../App.jsx";
import { ApiError } from "../utils/errors.js";

const mockWorkspaceService = { listWorkspaces: vi.fn() };
const mockAnalyticsService = {
  getDashboardOverview: vi.fn(),
  getRecentActivity: vi.fn(),
  getUpcomingDeadlines: vi.fn(),
};
const mockTaskService = { getMyTasks: vi.fn() };

vi.mock("../services/workspace.service.js", () => ({
  listWorkspaces: (...args) => mockWorkspaceService.listWorkspaces(...args),
  getWorkspace: vi.fn(),
  listWorkspaceMembers: vi.fn(async () => []),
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

vi.mock("../services/analytics.service.js", () => ({
  getDashboardOverview: (...args) => mockAnalyticsService.getDashboardOverview(...args),
  getRecentActivity: (...args) => mockAnalyticsService.getRecentActivity(...args),
  getUpcomingDeadlines: (...args) => mockAnalyticsService.getUpcomingDeadlines(...args),
  getTaskAnalytics: vi.fn(),
  getProjectAnalytics: vi.fn(),
}));

vi.mock("../services/task.service.js", () => ({
  getMyTasks: (...args) => mockTaskService.getMyTasks(...args),
  listTasks: vi.fn(),
  getTask: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  updateTaskStatus: vi.fn(),
  assignTask: vi.fn(),
  deleteTask: vi.fn(),
}));

const user = { id: "u1", name: "Jordan Patel", email: "jordan@example.com" };
const ws1 = { id: "ws1", name: "Alpha Org", slug: "alpha-org" };
const ws2 = { id: "ws2", name: "Beta Org", slug: "beta-org" };

function renderDashboard() {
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
      <MemoryRouter initialEntries={["/"]}>
        <App authService={authService} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWorkspaceService.listWorkspaces.mockResolvedValue([ws1, ws2]);
    mockAnalyticsService.getDashboardOverview.mockResolvedValue({
      projects: { total: 4, planning: 1, inProgress: 2, completed: 1 },
      tasks: { total: 12, todo: 3, inProgress: 5, completed: 4, overdue: 2, dueToday: 1, dueNext7Days: 3 },
      members: { total: 6 },
    });
    mockTaskService.getMyTasks.mockResolvedValue({
      summary: { total: 3, todo: 1, inProgress: 1, completed: 1, overdue: 1 },
      tasks: [
        { id: "t1", title: "Review spec", projectId: "p1", status: "IN_PROGRESS", priority: "HIGH" },
      ],
    });
    mockAnalyticsService.getUpcomingDeadlines.mockResolvedValue({
      tasks: [
        {
          id: "t2",
          title: "Prepare demo",
          projectId: "p1",
          priority: "HIGH",
          status: "TODO",
          deadlineBucket: "DUE_TODAY",
          dueDate: "2026-12-26T18:00:00.000Z",
        },
      ],
    });
    mockAnalyticsService.getRecentActivity.mockResolvedValue({
      activities: [
        {
          id: "a1",
          actor: { name: "Alex" },
          action: "TASK_STATUS_CHANGED",
          entityType: "TASK",
          projectId: "p1",
          taskId: "t1",
          metadata: { oldStatus: "TODO", newStatus: "IN_PROGRESS" },
          createdAt: "2026-12-26T08:00:00.000Z",
        },
      ],
    });
  });

  test("renders overview metrics, my tasks summary, upcoming deadlines, recent activity, and switches workspace", async () => {
    renderDashboard();

    expect(await screen.findByRole("heading", { name: "Welcome to TaskFlow" })).toBeInTheDocument();
    expect(await screen.findByText("12")).toBeInTheDocument();
    expect(screen.getByText("Review spec")).toBeInTheDocument();
    expect(screen.getByText("Prepare demo")).toBeInTheDocument();
    expect(screen.getByText(/changed task status/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Select dashboard workspace"), {
      target: { value: ws2.id },
    });
    await waitFor(() => {
      expect(mockAnalyticsService.getDashboardOverview).toHaveBeenCalledWith(ws2.id);
    });
  });

  test("renders empty state when user has no workspaces and handles API errors", async () => {
    mockWorkspaceService.listWorkspaces.mockResolvedValueOnce([]);
    const { unmount } = renderDashboard();
    expect(await screen.findByText("No workspace selected")).toBeInTheDocument();
    unmount();

    mockWorkspaceService.listWorkspaces.mockResolvedValueOnce([ws1]);
    mockAnalyticsService.getDashboardOverview.mockRejectedValueOnce(
      new ApiError("Overview failed.", { status: 500 }),
    );
    renderDashboard();
    expect(await screen.findByText("Overview failed.")).toBeInTheDocument();
  });
});
