import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import WorkspaceAnalyticsPage from "./WorkspaceAnalyticsPage.jsx";

const mockAnalyticsService = {
  getTaskAnalytics: vi.fn(),
  getProjectAnalytics: vi.fn(),
};

vi.mock("../../services/analytics.service.js", () => ({
  getTaskAnalytics: (...args) => mockAnalyticsService.getTaskAnalytics(...args),
  getProjectAnalytics: (...args) => mockAnalyticsService.getProjectAnalytics(...args),
  getDashboardOverview: vi.fn(),
  getRecentActivity: vi.fn(),
  getUpcomingDeadlines: vi.fn(),
}));

vi.mock("../../services/workspace.service.js", () => ({
  getWorkspace: vi.fn(async () => ({ id: "ws1", name: "Alpha Org" })),
  listWorkspaces: vi.fn(async () => []),
}));

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

function renderAnalytics() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/workspaces/ws1/analytics"]}>
        <Routes>
          <Route
            path="/workspaces/:workspaceId/analytics"
            element={<WorkspaceAnalyticsPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("WorkspaceAnalyticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("renders task and project analytics including zero-task projects", async () => {
    mockAnalyticsService.getTaskAnalytics.mockResolvedValue({
      total: 10,
      byStatus: { TODO: 3, IN_PROGRESS: 2, COMPLETED: 5 },
      byPriority: { LOW: 2, MEDIUM: 5, HIGH: 3 },
      completed: 5,
      incomplete: 5,
      overdue: 1,
      completionPercentage: 50,
    });
    mockAnalyticsService.getProjectAnalytics.mockResolvedValue({
      total: 2,
      byStatus: { PLANNING: 1, ACTIVE: 1, COMPLETED: 0 },
      byCreationDate: [{ date: "2026-12-01", count: 2 }],
      projects: [
        {
          id: "p1",
          name: "Alpha Launch",
          status: "ACTIVE",
          tasks: { total: 10, completed: 5, overdue: 1 },
          completionPercentage: 50,
        },
        {
          id: "p2",
          name: "Empty Project",
          status: "PLANNING",
          tasks: { total: 0, completed: 0, overdue: 0 },
          completionPercentage: 0,
        },
      ],
    });

    renderAnalytics();

    expect((await screen.findAllByText("50%")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("5 / 5")).toBeInTheDocument();
    expect(await screen.findByText("Alpha Launch")).toBeInTheDocument();
    expect(screen.getByText("Empty Project")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Task status distribution chart" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Task priority distribution chart" })).toBeInTheDocument();
  });

  test("renders empty states for zero-data workspaces", async () => {
    mockAnalyticsService.getTaskAnalytics.mockResolvedValue({
      total: 0,
      byStatus: { TODO: 0, IN_PROGRESS: 0, COMPLETED: 0 },
      byPriority: { LOW: 0, MEDIUM: 0, HIGH: 0 },
      completed: 0,
      incomplete: 0,
      overdue: 0,
      completionPercentage: 0,
    });
    mockAnalyticsService.getProjectAnalytics.mockResolvedValue({
      total: 0,
      byStatus: { PLANNING: 0, ACTIVE: 0, COMPLETED: 0 },
      byCreationDate: [],
      projects: [],
    });

    renderAnalytics();

    expect(await screen.findByText("No task data yet")).toBeInTheDocument();
    expect(await screen.findByText("No priority data yet")).toBeInTheDocument();
    expect(await screen.findByText("No project data yet")).toBeInTheDocument();
    expect(await screen.findByText("No active projects")).toBeInTheDocument();
  });
});
