import express from "express";
import { createAuthMiddleware } from "../auth/auth.middleware.js";
import { createActivityController } from "./activity.controller.js";

export function createActivityRouter({
  service,
  controller,
  authentication = createAuthMiddleware(),
} = {}) {
  const resolvedController =
    controller ?? createActivityController(service);
  const router = express.Router();

  router.get(
    "/:workspaceId/projects/:projectId/tasks/:taskId/activity",
    authentication.authenticate,
    resolvedController.listActivities,
  );
  router.get(
    "/:workspaceId/projects/:projectId/activity",
    authentication.authenticate,
    resolvedController.listActivities,
  );
  router.get(
    "/:workspaceId/activity",
    authentication.authenticate,
    resolvedController.listActivities,
  );

  return router;
}

const activityRouter = createActivityRouter();

export default activityRouter;
