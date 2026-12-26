import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as projectService from "../services/project.service.js";

export const projectKeys = {
  allForWorkspace: (workspaceId) => ["workspaces", workspaceId, "projects"],
  list: (workspaceId, filters) => [
    "workspaces",
    workspaceId,
    "projects",
    "list",
    filters,
  ],
  detail: (workspaceId, projectId) => [
    "workspaces",
    workspaceId,
    "projects",
    "detail",
    projectId,
  ],
  members: (workspaceId, projectId) => [
    "workspaces",
    workspaceId,
    "projects",
    "detail",
    projectId,
    "members",
  ],
};

export function useProjects(workspaceId, filters = {}) {
  return useQuery({
    queryKey: projectKeys.list(workspaceId, filters),
    queryFn: () => projectService.listProjects(workspaceId, filters),
    enabled: Boolean(workspaceId),
  });
}

export function useProject(workspaceId, projectId) {
  return useQuery({
    queryKey: projectKeys.detail(workspaceId, projectId),
    queryFn: () => projectService.getProject(workspaceId, projectId),
    enabled: Boolean(workspaceId) && Boolean(projectId),
  });
}

export function useProjectMembers(workspaceId, projectId) {
  return useQuery({
    queryKey: projectKeys.members(workspaceId, projectId),
    queryFn: () => projectService.listProjectMembers(workspaceId, projectId),
    enabled: Boolean(workspaceId) && Boolean(projectId),
  });
}

export function useCreateProject(workspaceId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => projectService.createProject(workspaceId, payload),
    onSuccess: (data) => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.allForWorkspace(workspaceId),
      });
      if (data?.project?.id) {
        queryClient.setQueryData(
          projectKeys.detail(workspaceId, data.project.id),
          data.project,
        );
      }
    },
  });
}

export function useUpdateProject(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      projectService.updateProject(workspaceId, projectId, payload),
    onSuccess: (project) => {
      if (project) {
        queryClient.setQueryData(
          projectKeys.detail(workspaceId, projectId),
          project,
        );
      }
      queryClient.invalidateQueries({
        queryKey: projectKeys.allForWorkspace(workspaceId),
      });
    },
  });
}

export function useArchiveProject(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => projectService.archiveProject(workspaceId, projectId),
    onSuccess: (project) => {
      if (project) {
        queryClient.setQueryData(
          projectKeys.detail(workspaceId, projectId),
          project,
        );
      }
      queryClient.invalidateQueries({
        queryKey: projectKeys.allForWorkspace(workspaceId),
      });
    },
  });
}

export function useAddProjectMember(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      projectService.addProjectMember(workspaceId, projectId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.members(workspaceId, projectId),
      });
    },
  });
}

export function useUpdateProjectMemberRole(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, role }) =>
      projectService.updateProjectMemberRole(
        workspaceId,
        projectId,
        memberId,
        role,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.members(workspaceId, projectId),
      });
    },
  });
}

export function useRemoveProjectMember(workspaceId, projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId) =>
      projectService.removeProjectMember(workspaceId, projectId, memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.members(workspaceId, projectId),
      });
    },
  });
}
