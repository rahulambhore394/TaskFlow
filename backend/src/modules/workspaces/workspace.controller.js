import * as defaultWorkspaceService from "./workspace.service.js";

export function createWorkspaceController(service = defaultWorkspaceService) {
  function handle(handler, statusCode = 200) {
    return async (request, response, next) => {
      try {
        const data = await handler(request);
        response.status(statusCode).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    };
  }

  return Object.freeze({
    createWorkspace: handle(
      (request) =>
        service.createWorkspace(request.auth.userId, request.body),
      201,
    ),
    listWorkspaces: handle((request) =>
      service.listWorkspaces(request.auth.userId),
    ),
    getWorkspace: handle((request) =>
      service.getWorkspace(
        request.auth.userId,
        request.params.workspaceId,
      ),
    ),
    updateWorkspace: handle((request) =>
      service.updateWorkspace(
        request.auth.userId,
        request.params.workspaceId,
        request.body,
      ),
    ),
    archiveWorkspace: handle((request) =>
      service.archiveWorkspace(
        request.auth.userId,
        request.params.workspaceId,
      ),
    ),
    listMembers: handle((request) =>
      service.listMembers(
        request.auth.userId,
        request.params.workspaceId,
      ),
    ),
    updateMemberRole: handle((request) =>
      service.updateMemberRole(
        request.auth.userId,
        request.params.workspaceId,
        request.params.memberId,
        request.body,
      ),
    ),
    removeMember: handle((request) =>
      service.removeMember(
        request.auth.userId,
        request.params.workspaceId,
        request.params.memberId,
      ),
    ),
    createInvitation: handle(
      (request) =>
        service.createInvitation(
          request.auth.userId,
          request.params.workspaceId,
          request.body,
        ),
      201,
    ),
    revokeInvitation: handle((request) =>
      service.revokeInvitation(
        request.auth.userId,
        request.params.workspaceId,
        request.params.invitationId,
      ),
    ),
    getInvitation: handle((request) =>
      service.getInvitationDetails(request.params.token),
    ),
    acceptInvitation: handle((request) =>
      service.acceptInvitation(
        request.auth.userId,
        request.params.token,
      ),
    ),
  });
}
