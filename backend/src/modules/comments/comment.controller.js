import * as defaultCommentService from "./comment.service.js";

export function createCommentController(service = defaultCommentService) {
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
    request.params.taskId,
  ];

  return Object.freeze({
    listComments: handle((request) =>
      service.listComments(...params(request), request.query),
    ),
    createComment: handle(
      (request) =>
        service.createComment(...params(request), request.body),
      201,
    ),
    updateComment: handle((request) =>
      service.updateComment(
        ...params(request),
        request.params.commentId,
        request.body,
      ),
    ),
    deleteComment: handle((request) =>
      service.deleteComment(
        ...params(request),
        request.params.commentId,
      ),
    ),
  });
}
