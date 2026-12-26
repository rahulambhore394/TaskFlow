import express from "express";
import { createAuthMiddleware } from "../auth/auth.middleware.js";
import { createWorkspaceAuthorization } from "../workspaces/workspace.middleware.js";
import { createAnalyticsController } from "./analytics.controller.js";

export function createAnalyticsRouter({
  service,
  controller,
  authentication = createAuthMiddleware(),
  authorization = createWorkspaceAuthorization(),
} = {}) {
  const resolvedController =
    controller ?? createAnalyticsController(service);
  const router = express.Router();

  router.get(
    "/:workspaceId/dashboard/overview",
    authentication.authenticate,
    authorization.requireWorkspaceMember,
    resolvedController.getDashboardOverview,
  );
  router.get(
    "/:workspaceId/dashboard/my-tasks",
    authentication.authenticate,
    authorization.requireWorkspaceMember,
    resolvedController.getMyTasksDashboard,
  );
  router.get(
    "/:workspaceId/dashboard/recent-activity",
    authentication.authenticate,
    authorization.requireWorkspaceMember,
    resolvedController.getRecentActivity,
  );
  router.get(
    "/:workspaceId/dashboard/upcoming-deadlines",
    authentication.authenticate,
    authorization.requireWorkspaceMember,
    resolvedController.getUpcomingDeadlines,
  );
  router.get(
    "/:workspaceId/analytics/tasks",
    authentication.authenticate,
    authorization.requireWorkspaceMember,
    resolvedController.getTaskAnalytics,
  );
  router.get(
    "/:workspaceId/analytics/projects",
    authentication.authenticate,
    authorization.requireWorkspaceMember,
    resolvedController.getProjectAnalytics,
  );

  return router;
}

const analyticsRouter = createAnalyticsRouter();

export default analyticsRouter;
