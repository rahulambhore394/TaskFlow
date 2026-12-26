import * as defaultAnalyticsService from "./analytics.service.js";

export function createAnalyticsController(service = defaultAnalyticsService) {
  return Object.freeze({
    getDashboardOverview: async (request, response, next) => {
      try {
        const data = await service.getDashboardOverview({
          actorId: request.auth.userId,
          workspaceId: request.params.workspaceId,
          rawQuery: request.query,
        });
        response.status(200).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    getTaskAnalytics: async (request, response, next) => {
      try {
        const data = await service.getTaskAnalytics({
          actorId: request.auth.userId,
          workspaceId: request.params.workspaceId,
          rawQuery: request.query,
        });
        response.status(200).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    getProjectAnalytics: async (request, response, next) => {
      try {
        const data = await service.getProjectAnalytics({
          actorId: request.auth.userId,
          workspaceId: request.params.workspaceId,
          rawQuery: request.query,
        });
        response.status(200).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    getMyTasksDashboard: async (request, response, next) => {
      try {
        const data = await service.getMyTasksDashboard({
          actorId: request.auth.userId,
          workspaceId: request.params.workspaceId,
          rawQuery: request.query,
        });
        response.status(200).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    getRecentActivity: async (request, response, next) => {
      try {
        const data = await service.getRecentActivity({
          actorId: request.auth.userId,
          workspaceId: request.params.workspaceId,
          rawQuery: request.query,
        });
        response.status(200).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    getUpcomingDeadlines: async (request, response, next) => {
      try {
        const data = await service.getUpcomingDeadlines({
          actorId: request.auth.userId,
          workspaceId: request.params.workspaceId,
          rawQuery: request.query,
        });
        response.status(200).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },
  });
}
