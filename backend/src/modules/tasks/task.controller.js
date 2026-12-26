import * as defaultTaskService from "./task.service.js";

export function createTaskController(service = defaultTaskService) {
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

  const params = (request) => [
    request.auth.userId,
    request.params.workspaceId,
    request.params.projectId,
  ];

  return Object.freeze({
    createTask: handle(
      (request) => service.createTask(...params(request), request.body),
      201,
    ),
    listTasks: handle((request) =>
      service.listTasks(...params(request), request.query),
    ),
    getTask: handle((request) =>
      service.getTask(...params(request), request.params.taskId),
    ),
    updateTask: handle((request) =>
      service.updateTask(
        ...params(request),
        request.params.taskId,
        request.body,
      ),
    ),
    updateTaskStatus: handle((request) =>
      service.updateTaskStatus(
        ...params(request),
        request.params.taskId,
        request.body,
      ),
    ),
    updateTaskAssignee: handle((request) =>
      service.updateTaskAssignee(
        ...params(request),
        request.params.taskId,
        request.body,
      ),
    ),
    deleteTask: handle((request) =>
      service.deleteTask(...params(request), request.params.taskId),
    ),
  });
}
