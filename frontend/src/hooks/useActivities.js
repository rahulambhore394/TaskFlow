import { useQuery } from "@tanstack/react-query";
import * as activityService from "../services/activity.service.js";

export const activityKeys = {
  workspace: (workspaceId) => ["workspaces", workspaceId, "activity"],
  workspaceList: (workspaceId, params) => [
    "workspaces",
    workspaceId,
    "activity",
    "list",
    params,
  ],
  project: (workspaceId, projectId) => [
    "workspaces",
    workspaceId,
    "projects",
    projectId,
    "activity",
  ],
  projectList: (workspaceId, projectId, params) => [
    "workspaces",
    workspaceId,
    "projects",
    projectId,
    "activity",
    "list",
    params,
  ],
  task: (workspaceId, projectId, taskId) => [
    "workspaces",
    workspaceId,
    "projects",
    projectId,
    "tasks",
    taskId,
    "activity",
  ],
  taskList: (workspaceId, projectId, taskId, params) => [
    "workspaces",
    workspaceId,
    "projects",
    projectId,
    "tasks",
    taskId,
    "activity",
    "list",
    params,
  ],
};

export function useWorkspaceActivities(workspaceId, params = {}) {
  return useQuery({
    queryKey: activityKeys.workspaceList(workspaceId, params),
    queryFn: () => activityService.listWorkspaceActivities(workspaceId, params),
    enabled: Boolean(workspaceId),
  });
}

export function useProjectActivities(workspaceId, projectId, params = {}) {
  return useQuery({
    queryKey: activityKeys.projectList(workspaceId, projectId, params),
    queryFn: () =>
      activityService.listProjectActivities(workspaceId, projectId, params),
    enabled: Boolean(workspaceId) && Boolean(projectId),
  });
}

export function useTaskActivities(
  workspaceId,
  projectId,
  taskId,
  params = {},
  { enabled = true } = {},
) {
  return useQuery({
    queryKey: activityKeys.taskList(workspaceId, projectId, taskId, params),
    queryFn: () =>
      activityService.listTaskActivities(workspaceId, projectId, taskId, params),
    enabled: Boolean(workspaceId) && Boolean(projectId) && Boolean(taskId) && enabled,
  });
}
