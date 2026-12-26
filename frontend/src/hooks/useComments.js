import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as commentService from "../services/comment.service.js";
import { activityKeys } from "./useActivities.js";

export const commentKeys = {
  forTask: (workspaceId, projectId, taskId) => [
    "workspaces",
    workspaceId,
    "projects",
    projectId,
    "tasks",
    taskId,
    "comments",
  ],
  list: (workspaceId, projectId, taskId, params) => [
    "workspaces",
    workspaceId,
    "projects",
    projectId,
    "tasks",
    taskId,
    "comments",
    params,
  ],
};

function invalidateCommentAndActivity(queryClient, workspaceId, projectId, taskId) {
  queryClient.invalidateQueries({
    queryKey: commentKeys.forTask(workspaceId, projectId, taskId),
  });
  queryClient.invalidateQueries({
    queryKey: activityKeys.workspace(workspaceId),
  });
  queryClient.invalidateQueries({
    queryKey: activityKeys.project(workspaceId, projectId),
  });
  queryClient.invalidateQueries({
    queryKey: activityKeys.task(workspaceId, projectId, taskId),
  });
  queryClient.invalidateQueries({
    queryKey: ["workspaces", workspaceId, "dashboard", "recent-activity"],
  });
}

export function useComments(workspaceId, projectId, taskId, params = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: commentKeys.list(workspaceId, projectId, taskId, params),
    queryFn: () => commentService.listComments(workspaceId, projectId, taskId, params),
    enabled: Boolean(workspaceId) && Boolean(projectId) && Boolean(taskId) && enabled,
  });
}

export function useCreateComment(workspaceId, projectId, taskId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content) =>
      commentService.createComment(workspaceId, projectId, taskId, content),
    onSuccess: () => {
      invalidateCommentAndActivity(queryClient, workspaceId, projectId, taskId);
    },
  });
}

export function useUpdateComment(workspaceId, projectId, taskId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, content }) =>
      commentService.updateComment(workspaceId, projectId, taskId, commentId, content),
    onSuccess: () => {
      invalidateCommentAndActivity(queryClient, workspaceId, projectId, taskId);
    },
  });
}

export function useDeleteComment(workspaceId, projectId, taskId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId) =>
      commentService.deleteComment(workspaceId, projectId, taskId, commentId),
    onSuccess: () => {
      invalidateCommentAndActivity(queryClient, workspaceId, projectId, taskId);
    },
  });
}
