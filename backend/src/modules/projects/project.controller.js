import * as defaultProjectService from "./project.service.js";

export function createProjectController(service = defaultProjectService) {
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
    createProject: handle(
      (request) =>
        service.createProject(
          request.auth.userId,
          request.params.workspaceId,
          request.body,
        ),
      201,
    ),
    listProjects: handle((request) =>
      service.listProjects(
        request.auth.userId,
        request.params.workspaceId,
        request.query,
      ),
    ),
    getProject: handle((request) =>
      service.getProject(
        request.auth.userId,
        request.params.workspaceId,
        request.params.projectId,
      ),
    ),
    updateProject: handle((request) =>
      service.updateProject(
        request.auth.userId,
        request.params.workspaceId,
        request.params.projectId,
        request.body,
      ),
    ),
    archiveProject: handle((request) =>
      service.archiveProject(
        request.auth.userId,
        request.params.workspaceId,
        request.params.projectId,
      ),
    ),
    listProjectMembers: handle((request) =>
      service.listProjectMembers(
        request.auth.userId,
        request.params.workspaceId,
        request.params.projectId,
      ),
    ),
    addProjectMember: handle(
      (request) =>
        service.addProjectMember(
          request.auth.userId,
          request.params.workspaceId,
          request.params.projectId,
          request.body,
        ),
      201,
    ),
    updateProjectMemberRole: handle((request) =>
      service.updateProjectMemberRole(
        request.auth.userId,
        request.params.workspaceId,
        request.params.projectId,
        request.params.memberId,
        request.body,
      ),
    ),
    removeProjectMember: handle((request) =>
      service.removeProjectMember(
        request.auth.userId,
        request.params.workspaceId,
        request.params.projectId,
        request.params.memberId,
      ),
    ),
  });
}
