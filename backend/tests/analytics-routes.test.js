import express from "express";
import request from "supertest";
import { jest } from "@jest/globals";
import { describe, expect, test } from "@jest/globals";
import { createApp } from "../src/app.js";
import { createAnalyticsRouter } from "../src/modules/analytics/analytics.routes.js";
import { createWorkspaceAuthorization } from "../src/modules/workspaces/workspace.middleware.js";
import { createAnalyticsHarness, ids } from "./helpers/analytics-test-helpers.js";

function createTestApp(harness, { userId = ids.admin, authenticated = true, serviceOverride } = {}) {
  const authentication = {
    authenticate: (req, _res, next) => {
      if (!authenticated) {
        const error = new Error("Authentication required.");
        error.statusCode = 401;
        return next(error);
      }
      req.auth = { userId };
      next();
    },
    requireCsrf: (_req, _res, next) => next(),
  };

  const authorization = createWorkspaceAuthorization({
    WorkspaceModel: harness.WorkspaceModel,
    WorkspaceMemberModel: harness.WorkspaceMemberModel,
  });

  return createApp("http://localhost:5173", {
    configuredAuthRouter: express.Router(),
    configuredActivityRouter: express.Router(),
    configuredCommentRouter: express.Router(),
    configuredTaskRouter: express.Router(),
    configuredProjectRouter: express.Router(),
    configuredWorkspaceRouter: express.Router(),
    configuredInvitationRouter: express.Router(),
    configuredAnalyticsRouter: createAnalyticsRouter({
      service: serviceOverride ?? harness.service,
      authentication,
      authorization,
    }),
  });
}

describe("analytics routes", () => {
  test("serves all six dashboard and analytics endpoints", async () => {
    const harness = createAnalyticsHarness();
    const app = createTestApp(harness);

    const overview = await request(app).get(
      `/api/v1/workspaces/${ids.workspace}/dashboard/overview`,
    );
    expect(overview.status).toBe(200);
    expect(overview.body.success).toBe(true);
    expect(overview.body.data.projects.total).toBe(4);
    expect(overview.body.data.tasks.total).toBe(9);

    const tasks = await request(app).get(
      `/api/v1/workspaces/${ids.workspace}/analytics/tasks?projectId=${ids.projectAlpha}`,
    );
    expect(tasks.status).toBe(200);
    expect(tasks.body.data.total).toBe(7);

    const projects = await request(app).get(
      `/api/v1/workspaces/${ids.workspace}/analytics/projects`,
    );
    expect(projects.status).toBe(200);
    expect(projects.body.data.projects).toHaveLength(4);

    const myTasks = await request(app).get(
      `/api/v1/workspaces/${ids.workspace}/dashboard/my-tasks`,
    );
    expect(myTasks.status).toBe(200);
    expect(myTasks.body.data.summary.total).toBe(3); // 105, 106, 110 assigned to admin

    const activity = await request(app).get(
      `/api/v1/workspaces/${ids.workspace}/dashboard/recent-activity?limit=2`,
    );
    expect(activity.status).toBe(200);
    expect(activity.body.data.activities).toHaveLength(2);

    const deadlines = await request(app).get(
      `/api/v1/workspaces/${ids.workspace}/dashboard/upcoming-deadlines`,
    );
    expect(deadlines.status).toBe(200);
    expect(deadlines.body.data.summary.total).toBe(5);
  });

  test("enforces authentication, workspace membership, and strict validation", async () => {
    const harness = createAnalyticsHarness();

    const unauthApp = createTestApp(harness, { authenticated: false });
    const unauth = await request(unauthApp).get(
      `/api/v1/workspaces/${ids.workspace}/dashboard/overview`,
    );
    expect(unauth.status).toBe(401);

    const outsiderApp = createTestApp(harness, { userId: ids.otherUser });
    const forbidden = await request(outsiderApp).get(
      `/api/v1/workspaces/${ids.workspace}/dashboard/overview`,
    );
    expect(forbidden.status).toBe(404);

    const adminApp = createTestApp(harness);
    const badId = await request(adminApp).get(
      "/api/v1/workspaces/invalid-id/dashboard/overview",
    );
    expect(badId.status).toBe(400);

    const spoofed = await request(adminApp).get(
      `/api/v1/workspaces/${ids.workspace}/dashboard/my-tasks?userId=${ids.member}`,
    );
    expect(spoofed.status).toBe(400);
  });

  test("masks unexpected database failures as generic 500 errors", async () => {
    const harness = createAnalyticsHarness();
    const failingService = {
      ...harness.service,
      getDashboardOverview: jest
        .fn()
        .mockRejectedValue(new Error("MongoServerError: sensitive internal detail")),
    };
    const app = createTestApp(harness, { serviceOverride: failingService });

    const response = await request(app).get(
      `/api/v1/workspaces/${ids.workspace}/dashboard/overview`,
    );
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      message: "Internal server error",
    });
  });
});
