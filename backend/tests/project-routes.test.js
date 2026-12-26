import express from "express";
import request from "supertest";
import { createApp as createTaskFlowApp } from "../src/app.js";
import { createProjectRouter } from "../src/modules/projects/project.routes.js";
import { createWorkspaceAuthorization } from "../src/modules/workspaces/workspace.middleware.js";
import {
  createProjectHarness,
  otherWorkspaceId,
  ownerId,
  workspaceId,
} from "./helpers/project-test-helpers.js";

function createApp(harness) {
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
  const app = createTaskFlowApp("http://localhost:5173", {
    configuredAuthRouter: express.Router(),
    configuredProjectRouter: createProjectRouter({
      service: harness.service,
      authentication,
      authorization,
    }),
    configuredWorkspaceRouter: express.Router(),
    configuredInvitationRouter: express.Router(),
  });

  return { app, csrfChecks: () => csrfChecks };
}

describe("project API routes", () => {
  test("mounts under a workspace, preserves route params, and requires CSRF for writes", async () => {
    const harness = createProjectHarness();
    const created = await harness.service.createProject(ownerId, workspaceId, {
      name: "Route project",
    });
    const { app, csrfChecks } = createApp(harness);

    const details = await request(app).get(
      `/api/v1/workspaces/${workspaceId}/projects/${created.project.id}`,
    );
    const create = await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .send({ name: "Created through route" });

    expect(details.status).toBe(200);
    expect(details.body.data.project).toMatchObject({
      id: created.project.id,
      workspaceId,
    });
    expect(create.status).toBe(201);
    expect(create.body.data.project).toMatchObject({
      name: "Created through route",
      workspaceId,
    });
    expect(csrfChecks()).toBe(1);
  });

  test("rejects malformed project IDs and hides workspaces without active membership", async () => {
    const harness = createProjectHarness();
    const { app } = createApp(harness);

    const malformed = await request(app).get(
      `/api/v1/workspaces/${workspaceId}/projects/not-an-id`,
    );
    const inaccessible = await request(app).get(
      `/api/v1/workspaces/${otherWorkspaceId}/projects`,
    );

    expect(malformed.status).toBe(400);
    expect(inaccessible.status).toBe(404);
    expect(inaccessible.body.message).toBe("Workspace not found.");
  });
});
