import express from "express";
import { jest } from "@jest/globals";
import request from "supertest";
import { createApp as createTaskFlowApp } from "../src/app.js";
import {
  createInvitationRouter,
  createWorkspaceRouter,
} from "../src/modules/workspaces/workspace.routes.js";
import { createWorkspaceAuthorization } from "../src/modules/workspaces/workspace.middleware.js";
import {
  createWorkspaceHarness,
  makeWorkspaceUser,
  managerId,
  ownerId,
  testTime,
} from "./helpers/workspace-test-helpers.js";

function createApp({
  harness,
  service = harness.service,
  currentUser = { value: ownerId },
  rateLimitStoreFactory,
} = {}) {
  let csrfChecks = 0;
  const authentication = {
    authenticate: (req, _res, next) => {
      req.auth = { userId: currentUser.value };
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
  const app = express();
  app.use(express.json());
  app.use(
    "/api/v1/workspaces",
    createWorkspaceRouter({
      service,
      authentication,
      authorization,
      rateLimitStoreFactory,
    }),
  );
  app.use(
    "/api/v1/invitations",
    createInvitationRouter({
      service,
      authentication,
      rateLimitStoreFactory,
    }),
  );
  app.use((error, _req, res, _next) =>
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode ? error.message : "Internal server error",
    }),
  );
  return { app, csrfChecks: () => csrfChecks };
}

describe("workspace API routes and authorization", () => {
  test("mounts workspace and invitation routers under the versioned API prefix", async () => {
    const workspaceRouter = express.Router();
    workspaceRouter.get("/", (_req, res) => res.status(200).send("workspace"));
    const invitationRouter = express.Router();
    invitationRouter.get("/", (_req, res) => res.status(200).send("invite"));
    const app = createTaskFlowApp("http://localhost:5173", {
      configuredAuthRouter: express.Router(),
      configuredWorkspaceRouter: workspaceRouter,
      configuredInvitationRouter: invitationRouter,
    });

    const workspace = await request(app).get("/api/v1/workspaces");
    const invitation = await request(app).get("/api/v1/invitations");

    expect(workspace.text).toBe("workspace");
    expect(invitation.text).toBe("invite");
  });

  test("creates a workspace with an ADMIN membership and requires CSRF for writes", async () => {
    const harness = createWorkspaceHarness();
    const { app, csrfChecks } = createApp({ harness });

    const response = await request(app)
      .post("/api/v1/workspaces")
      .send({ name: "Design Team", owner: managerId });

    expect(response.status).toBe(400);
    expect(harness.workspaces.size).toBe(0);
    const created = await request(app)
      .post("/api/v1/workspaces")
      .send({ name: "Design Team" });
    expect(created.status).toBe(201);
    expect(created.body.data.membership.role).toBe("ADMIN");
    expect(csrfChecks()).toBe(2);
  });

  test("hides workspace details from users without active membership", async () => {
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId),
      ],
    });
    const created = await harness.service.createWorkspace(ownerId, {
      name: "Private",
    });
    const currentUser = { value: managerId };
    const { app } = createApp({ harness, currentUser });

    const response = await request(app).get(
      `/api/v1/workspaces/${created.workspace.id}`,
    );

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Workspace not found.");
  });

  test("denies MEMBER workspace-setting updates and rejects malformed IDs", async () => {
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId),
      ],
    });
    const created = await harness.service.createWorkspace(ownerId, {
      name: "Shared",
    });
    await harness.WorkspaceMemberModel.create({
      workspace: created.workspace.id,
      user: managerId,
      role: "MEMBER",
      status: "ACTIVE",
      joinedAt: testTime,
    });
    const { app } = createApp({
      harness,
      currentUser: { value: managerId },
    });

    const forbidden = await request(app)
      .patch(`/api/v1/workspaces/${created.workspace.id}`)
      .send({ name: "Escalated" });
    const malformed = await request(app).get("/api/v1/workspaces/not-an-id");

    expect(forbidden.status).toBe(403);
    expect(malformed.status).toBe(400);
  });

  test("rate limits invitation endpoints", async () => {
    class TestStore {
      hits = new Map();

      init() {}

      increment(key) {
        const totalHits = (this.hits.get(key) ?? 0) + 1;
        this.hits.set(key, totalHits);
        return {
          totalHits,
          resetTime: new Date(Date.now() + 15 * 60 * 1000),
        };
      }

      decrement(key) {
        this.hits.set(key, Math.max(0, (this.hits.get(key) ?? 0) - 1));
      }

      resetKey(key) {
        this.hits.delete(key);
      }
    }

    const harness = createWorkspaceHarness();
    const created = await harness.service.createWorkspace(ownerId, {
      name: "Invite limited",
    });
    const currentUser = { value: ownerId };
    const service = {
      createInvitation: jest.fn(async () => ({
        invitation: { id: "invitation" },
      })),
    };
    const authorization = {
      requireWorkspaceMember: (_req, _res, next) => next(),
      requireWorkspaceRole: () => (_req, _res, next) => next(),
    };
    const app = express();
    app.use(express.json());
    app.use(
      "/api/v1/workspaces",
      createWorkspaceRouter({
        service,
        authentication: {
          authenticate: (req, _res, next) => {
            req.auth = { userId: currentUser.value };
            next();
          },
          requireCsrf: (_req, _res, next) => next(),
        },
        authorization,
        rateLimitStoreFactory: () => new TestStore(),
      }),
    );
    app.use((error, _req, res, _next) =>
      res.status(error.statusCode || 500).json({ message: error.message }),
    );

    let response;
    for (let index = 0; index < 11; index += 1) {
      response = await request(app)
        .post(`/api/v1/workspaces/${created.workspace.id}/invitations`)
        .send({ email: `person-${index}@example.com`, role: "MEMBER" });
    }

    expect(response.status).toBe(429);
    expect(service.createInvitation).toHaveBeenCalledTimes(10);
  });
});
