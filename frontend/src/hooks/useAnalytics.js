import { useQuery } from "@tanstack/react-query";
import * as analyticsService from "../services/analytics.service.js";

export const analyticsKeys = {
  overview: (workspaceId) => ["workspaces", workspaceId, "dashboard", "overview"],
  recentActivity: (workspaceId, params) => [
    "workspaces",
    workspaceId,
    "dashboard",
    "recent-activity",
    params,
  ],
  upcomingDeadlines: (workspaceId, params) => [
    "workspaces",
    workspaceId,
    "dashboard",
    "upcoming-deadlines",
    params,
  ],
  taskAnalytics: (workspaceId, filters) => [
    "workspaces",
    workspaceId,
    "analytics",
    "tasks",
    filters,
  ],
  projectAnalytics: (workspaceId, params) => [
    "workspaces",
    workspaceId,
    "analytics",
    "projects",
    params,
  ],
};

export function useDashboardOverview(workspaceId) {
  return useQuery({
    queryKey: analyticsKeys.overview(workspaceId),
    queryFn: () => analyticsService.getDashboardOverview(workspaceId),
    enabled: Boolean(workspaceId),
  });
}

export function useRecentActivity(workspaceId, params = {}) {
  return useQuery({
    queryKey: analyticsKeys.recentActivity(workspaceId, params),
    queryFn: () => analyticsService.getRecentActivity(workspaceId, params),
    enabled: Boolean(workspaceId),
  });
}

export function useUpcomingDeadlines(workspaceId, params = {}) {
  return useQuery({
    queryKey: analyticsKeys.upcomingDeadlines(workspaceId, params),
    queryFn: () => analyticsService.getUpcomingDeadlines(workspaceId, params),
    enabled: Boolean(workspaceId),
  });
}

export function useTaskAnalytics(workspaceId, filters = {}) {
  return useQuery({
    queryKey: analyticsKeys.taskAnalytics(workspaceId, filters),
    queryFn: () => analyticsService.getTaskAnalytics(workspaceId, filters),
    enabled: Boolean(workspaceId),
  });
}

export function useProjectAnalytics(workspaceId, params = {}) {
  return useQuery({
    queryKey: analyticsKeys.projectAnalytics(workspaceId, params),
    queryFn: () => analyticsService.getProjectAnalytics(workspaceId, params),
    enabled: Boolean(workspaceId),
  });
}
