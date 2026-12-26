import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as workspaceService from "../services/workspace.service.js";

export const workspaceKeys = {
  all: ["workspaces"],
  detail: (workspaceId) => ["workspaces", workspaceId],
  members: (workspaceId) => ["workspaces", workspaceId, "members"],
  invitation: (token) => ["invitations", token],
};

export function useWorkspaces() {
  return useQuery({
    queryKey: workspaceKeys.all,
    queryFn: () => workspaceService.listWorkspaces(),
  });
}

export function useWorkspace(workspaceId) {
  return useQuery({
    queryKey: workspaceKeys.detail(workspaceId),
    queryFn: () => workspaceService.getWorkspace(workspaceId),
    enabled: Boolean(workspaceId),
  });
}

export function useWorkspaceMembers(workspaceId) {
  return useQuery({
    queryKey: workspaceKeys.members(workspaceId),
    queryFn: () => workspaceService.listWorkspaceMembers(workspaceId),
    enabled: Boolean(workspaceId),
  });
}

export function useCreateWorkspace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => workspaceService.createWorkspace(payload),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
      if (data?.workspace?.id) {
        queryClient.setQueryData(
          workspaceKeys.detail(data.workspace.id),
          data.workspace,
        );
      }
    },
  });
}

export function useUpdateWorkspace(workspaceId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      workspaceService.updateWorkspace(workspaceId, payload),
    onSuccess: (workspace) => {
      if (workspace) {
        queryClient.setQueryData(workspaceKeys.detail(workspaceId), workspace);
      }
      queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
      queryClient.invalidateQueries({
        queryKey: workspaceKeys.detail(workspaceId),
      });
    },
  });
}

export function useArchiveWorkspace(workspaceId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => workspaceService.archiveWorkspace(workspaceId),
    onSuccess: () => {
      queryClient.removeQueries({
        queryKey: workspaceKeys.detail(workspaceId),
      });
      queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
    },
  });
}

export function useUpdateWorkspaceMemberRole(workspaceId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, role }) =>
      workspaceService.updateWorkspaceMemberRole(workspaceId, memberId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: workspaceKeys.members(workspaceId),
      });
    },
  });
}

export function useRemoveWorkspaceMember(workspaceId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId }) =>
      workspaceService.removeWorkspaceMember(workspaceId, memberId),
    onSuccess: (_data, variables) => {
      if (variables.isSelf) {
        queryClient.removeQueries({
          queryKey: workspaceKeys.detail(workspaceId),
        });
        queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
      } else {
        queryClient.invalidateQueries({
          queryKey: workspaceKeys.members(workspaceId),
        });
        // Member removal affects project member eligibility too
        queryClient.invalidateQueries({
          queryKey: ["workspaces", workspaceId, "projects"],
        });
      }
    },
  });
}

export function useCreateWorkspaceInvitation(workspaceId) {
  return useMutation({
    mutationFn: (payload) =>
      workspaceService.createWorkspaceInvitation(workspaceId, payload),
  });
}

export function useRevokeWorkspaceInvitation(workspaceId) {
  return useMutation({
    mutationFn: (invitationId) =>
      workspaceService.revokeWorkspaceInvitation(workspaceId, invitationId),
  });
}

export function useInvitationDetails(token) {
  return useQuery({
    queryKey: workspaceKeys.invitation(token),
    queryFn: () => workspaceService.getInvitationDetails(token),
    enabled: Boolean(token),
    retry: false,
  });
}

export function useAcceptInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token) => workspaceService.acceptInvitation(token),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
    },
  });
}
