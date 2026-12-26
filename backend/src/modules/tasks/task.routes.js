import express from "express";
import { createAuthMiddleware } from "../auth/auth.middleware.js";
import { createWorkspaceAuthorization } from "../workspaces/workspace.middleware.js";
import { createTaskController } from "./task.controller.js";

export function createTaskRouter({
  service,
  controller,
  authentication = createAuthMiddleware(),
  authorization = createWorkspaceAuthorization(),
} = {}) {
  const resolvedController = controller ?? createTaskController(service);
  const router = express.Router({ mergeParams: true });

  router.use(authentication.authenticate);
  router.use(authorization.requireWorkspaceMember);

  router.post("/", authentication.requireCsrf, resolvedController.createTask);
  router.get("/", resolvedController.listTasks);
  router.get("/:taskId", resolvedController.getTask);
  router.patch(
    "/:taskId",
    authentication.requireCsrf,
    resolvedController.updateTask,
  );
  router.patch(
    "/:taskId/status",
    authentication.requireCsrf,
    resolvedController.updateTaskStatus,
  );
  router.patch(
    "/:taskId/assignee",
    authentication.requireCsrf,
    resolvedController.updateTaskAssignee,
  );
  router.delete(
    "/:taskId",
    authentication.requireCsrf,
    resolvedController.deleteTask,
  );

  return router;
}

const taskRouter = createTaskRouter();

export default taskRouter;
