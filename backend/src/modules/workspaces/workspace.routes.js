import express from "express";
import { rateLimit } from "express-rate-limit";
import { createAuthMiddleware } from "../auth/auth.middleware.js";
import { WORKSPACE_ROLES } from "./workspace.constants.js";
import { createWorkspaceController } from "./workspace.controller.js";
import { createWorkspaceAuthorization } from "./workspace.middleware.js";

function createRateLimiter(limit, rateLimitStoreFactory) {
  const options = {
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        message: "Too many workspace invitation requests. Try again later.",
      });
    },
  };
  if (rateLimitStoreFactory) options.store = rateLimitStoreFactory();
  return rateLimit(options);
}

export function createWorkspaceRouter({
  service,
  controller,
  authentication = createAuthMiddleware(),
  authorization = createWorkspaceAuthorization(),
  rateLimitStoreFactory,
} = {}) {
  if (
    rateLimitStoreFactory !== undefined &&
    typeof rateLimitStoreFactory !== "function"
  ) {
    throw new TypeError("rateLimitStoreFactory must be a function.");
  }

  const resolvedController =
    controller ?? createWorkspaceController(service);
  const router = express.Router();
  const limiter = (limit) =>
    createRateLimiter(limit, rateLimitStoreFactory);

  router.use(authentication.authenticate);
  router.post(
    "/",
    authentication.requireCsrf,
    resolvedController.createWorkspace,
  );
  router.get("/", resolvedController.listWorkspaces);

  router.get(
    "/:workspaceId/members",
    authorization.requireWorkspaceMember,
    resolvedController.listMembers,
  );
  router.patch(
    "/:workspaceId/members/:memberId",
    authorization.requireWorkspaceMember,
    authorization.requireWorkspaceRole(WORKSPACE_ROLES.ADMIN),
    authentication.requireCsrf,
    resolvedController.updateMemberRole,
  );
  router.delete(
    "/:workspaceId/members/:memberId",
    authorization.requireWorkspaceMember,
    authentication.requireCsrf,
    resolvedController.removeMember,
  );
  router.post(
    "/:workspaceId/invitations",
    limiter(10),
    authorization.requireWorkspaceMember,
    authentication.requireCsrf,
    resolvedController.createInvitation,
  );
  router.delete(
    "/:workspaceId/invitations/:invitationId",
    limiter(20),
    authorization.requireWorkspaceMember,
    authentication.requireCsrf,
    resolvedController.revokeInvitation,
  );
  router.patch(
    "/:workspaceId",
    authorization.requireWorkspaceMember,
    authorization.requireWorkspaceRole(WORKSPACE_ROLES.ADMIN),
    authentication.requireCsrf,
    resolvedController.updateWorkspace,
  );
  router.delete(
    "/:workspaceId",
    authorization.requireWorkspaceMember,
    authorization.requireWorkspaceRole(WORKSPACE_ROLES.ADMIN),
    authentication.requireCsrf,
    resolvedController.archiveWorkspace,
  );
  router.get(
    "/:workspaceId",
    authorization.requireWorkspaceMember,
    resolvedController.getWorkspace,
  );

  return router;
}

export function createInvitationRouter({
  service,
  controller,
  authentication = createAuthMiddleware(),
  rateLimitStoreFactory,
} = {}) {
  if (
    rateLimitStoreFactory !== undefined &&
    typeof rateLimitStoreFactory !== "function"
  ) {
    throw new TypeError("rateLimitStoreFactory must be a function.");
  }

  const resolvedController =
    controller ?? createWorkspaceController(service);
  const router = express.Router();
  const limiter = (limit) =>
    createRateLimiter(limit, rateLimitStoreFactory);

  router.get("/:token", limiter(30), resolvedController.getInvitation);
  router.post(
    "/:token/accept",
    limiter(10),
    authentication.authenticate,
    authentication.requireCsrf,
    resolvedController.acceptInvitation,
  );
  return router;
}

const workspaceRouter = createWorkspaceRouter();
const invitationRouter = createInvitationRouter();

export { invitationRouter };
export default workspaceRouter;
