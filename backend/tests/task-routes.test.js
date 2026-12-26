import express from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createTaskRouter } from "../src/modules/tasks/task.routes.js";
import { createWorkspaceAuthorization } from "../src/modules/workspaces/workspace.middleware.js";
import {
  createTaskHarness,
  ownerId,
  memberId,
  projectId,
  workspaceId,
} from "./helpers/task-test-helpers.js";

function createTestApp(harness) {
  let csrfChecks = 0;
  const authentication = {
    authenticate: (req, _res, next) => {
      req.auth = { userId: ownerId };
      next();
    },
    requireCsrf: (_req, _res, next) => {
      csrfChecks += 1;
      next();
    },
  };
  const authorization = createWorkspaceAuthorization({
    WorkspaceModel: harness.WorkspaceModel,
    WorkspaceMemberModel: harness.WorkspaceMemberModel,
  });
  const app = createApp("http://localhost:5173", {
    configuredProjectRouter: express.Router(),
    configuredTaskRouter: createTaskRouter({
      service: harness.service,
      authentication,
      authorization,
    }),
    configuredWorkspaceRouter: express.Router(),
    configuredInvitationRouter: express.Router(),
  });
  return { app, csrfChecks: () => csrfChecks };
}

describe("task API routes", () => {
  test("mounts workspace/project-scoped CRUD and applies authentication, membership, and CSRF middleware", async () => {
    const harness = createTaskHarness();
    const { app, csrfChecks } = createTestApp(harness);
    const path = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/tasks`;

    const created = await request(app).post(path).send({ title: "Route task" });
    expect(created.status).toBe(201);
    expect(created.body.data.task).toMatchObject({
      title: "Route task",
      workspaceId,
      projectId,
    });

    const listed = await request(app).get(path);
    expect(listed.status).toBe(200);
    expect(listed.body.data.tasks).toHaveLength(1);

    const completed = await request(app)
      .patch(`${path}/${created.body.data.task.id}/status`)
      .send({ status: "COMPLETED" });
    const assigned = await request(app)
      .patch(`${path}/${created.body.data.task.id}/assignee`)
      .send({ assignedTo: memberId });
    expect(completed.status).toBe(200);
    expect(completed.body.data.task.status).toBe("COMPLETED");
    expect(assigned.status).toBe(200);
    expect(assigned.body.data.task.assignedTo.id).toBe(memberId);
    expect(csrfChecks()).toBe(3);
  });

  test("returns consistent validation and missing-resource errors", async () => {
    const harness = createTaskHarness();
    const { app } = createTestApp(harness);
    const path = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/tasks`;

    const invalid = await request(app).post(path).send({ title: " " });
    const missing = await request(app).get(`${path}/not-an-id`);
    expect(invalid.status).toBe(400);
    expect(missing.status).toBe(400);
    expect(invalid.body.success).toBe(false);
    expect(missing.body.success).toBe(false);
  });
});
