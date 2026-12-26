import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as taskService from "../services/task.service.js";

export const taskKeys = {
  allForProject: (workspaceId, projectId) => [
    "workspaces",
    workspaceId,
    "projects",
    "detail",
    projectId,
    "tasks",
  ],
  list: (workspaceId, projectId, filters) => [
    "workspaces",
    workspaceId,
    "projects",
    "detail",
    projectId,
    "tasks",
    "list",
    filters,
  ],
  detail: (workspaceId, projectId, taskId) => [
    "workspaces",
    workspaceId,
    "projects",
    "detail",
    projectId,
    "tasks",
    "detail",
    taskId,
  ],
  myTasksForWorkspace: (workspaceId) => ["workspaces", workspaceId, "my-tasks"],
  myTasks: (workspaceId, params) => [
    "workspaces",
    workspaceId,
    "my-tasks",
    params,
  ],
};

function invalidateTaskScopes(queryClient, workspaceId, projectId, taskId) {
  queryClient.invalidateQueries({
    queryKey: taskKeys.allForProject(workspaceId, projectId),
  });
  if (taskId) {
    queryClient.invalidateQueries({
      queryKey: taskKeys.detail(workspaceId, projectId, taskId),
    });
  }
  queryClient.invalidateQueries({
    queryKey: taskKeys.myTasksForWorkspace(workspaceId),
  });
}

export function useTasks(workspaceId, projectId, filters = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: taskKeys.list(workspaceId, projectId, filters),
    queryFn: () => taskService.listTasks(workspaceId, projectId, filters),
    enabled: Boolean(workspaceId) && Boolean(projectId) && enabled,
  });
}

export function useTask(workspaceId, projectId, taskId) {
  return useQuery({
    queryKey: taskKeys.detail(workspaceId, projectId, taskId),
    queryFn: () => taskService.getTask(workspaceId, projectId, taskId),
    enabled: Boolean(workspaceId) && Boolean(projectId) && Boolean(taskId),
  });
}

export function useCreateTask(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => taskService.createTask(workspaceId, projectId, payload),
    onSuccess: (task) => {
      invalidateTaskScopes(queryClient, workspaceId, projectId, task?.id);
    },
  });
}

export function useUpdateTask(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, values }) =>
      taskService.updateTask(workspaceId, projectId, taskId, values),
    onSuccess: (task, variables) => {
      if (task) {
        queryClient.setQueryData(
          taskKeys.detail(workspaceId, projectId, variables.taskId),
          task,
        );
      }
      invalidateTaskScopes(queryClient, workspaceId, projectId, variables.taskId);
    },
  });
}

export function useUpdateTaskStatus(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, status }) =>
      taskService.updateTaskStatus(workspaceId, projectId, taskId, status),
    onSuccess: (task, variables) => {
      if (task) {
        queryClient.setQueryData(
          taskKeys.detail(workspaceId, projectId, variables.taskId),
          task,
        );
      }
      invalidateTaskScopes(queryClient, workspaceId, projectId, variables.taskId);
    },
  });
}

export function useAssignTask(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, assignedTo }) =>
      taskService.assignTask(workspaceId, projectId, taskId, assignedTo),
    onSuccess: (task, variables) => {
      if (task) {
        queryClient.setQueryData(
          taskKeys.detail(workspaceId, projectId, variables.taskId),
          task,
        );
      }
      invalidateTaskScopes(queryClient, workspaceId, projectId, variables.taskId);
    },
  });
}

export function useDeleteTask(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId) => taskService.deleteTask(workspaceId, projectId, taskId),
    onSuccess: (_data, taskId) => {
      queryClient.removeQueries({
        queryKey: taskKeys.detail(workspaceId, projectId, taskId),
      });
      invalidateTaskScopes(queryClient, workspaceId, projectId);
    },
  });
}

export function useMyTasks(workspaceId, params = {}) {
  return useQuery({
    queryKey: taskKeys.myTasks(workspaceId, params),
    queryFn: () => taskService.getMyTasks(workspaceId, params),
    enabled: Boolean(workspaceId),
  });
}
