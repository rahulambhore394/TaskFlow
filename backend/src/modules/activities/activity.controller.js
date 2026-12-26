import * as defaultActivityService from "./activity.service.js";

export function createActivityController(service = defaultActivityService) {
  return Object.freeze({
    listActivities: async (request, response, next) => {
      try {
        const data = await service.listActivities({
          actorId: request.auth.userId,
          workspaceId: request.params.workspaceId,
          projectId: request.params.projectId,
          taskId: request.params.taskId,
          rawQuery: request.query,
        });
        response.status(200).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },
  });
}
