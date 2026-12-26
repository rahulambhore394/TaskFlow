import express from "express";
import { createAuthMiddleware } from "../auth/auth.middleware.js";
import { createWorkspaceAuthorization } from "../workspaces/workspace.middleware.js";
import { createCommentController } from "./comment.controller.js";

export function createCommentRouter({
  service,
  controller,
  authentication = createAuthMiddleware(),
  authorization = createWorkspaceAuthorization(),
} = {}) {
  const resolvedController =
    controller ?? createCommentController(service);
  const router = express.Router({ mergeParams: true });

  router.use(authentication.authenticate);
  router.use(authorization.requireWorkspaceMember);
  router.get("/", resolvedController.listComments);
  router.post(
    "/",
    authentication.requireCsrf,
    resolvedController.createComment,
  );
  router.patch(
    "/:commentId",
    authentication.requireCsrf,
    resolvedController.updateComment,
  );
  router.delete(
    "/:commentId",
    authentication.requireCsrf,
    resolvedController.deleteComment,
  );

  return router;
}

const commentRouter = createCommentRouter();

export default commentRouter;
