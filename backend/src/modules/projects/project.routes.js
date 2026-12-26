import express from "express";
import { createAuthMiddleware } from "../auth/auth.middleware.js";
import { createWorkspaceAuthorization } from "../workspaces/workspace.middleware.js";
import { createProjectController } from "./project.controller.js";

export function createProjectRouter({
  service,
  controller,
  authentication = createAuthMiddleware(),
  authorization = createWorkspaceAuthorization(),
} = {}) {
  const resolvedController =
    controller ?? createProjectController(service);
  const router = express.Router({ mergeParams: true });

  router.use(authentication.authenticate);
  router.use(authorization.requireWorkspaceMember);

  router.post("/", authentication.requireCsrf, resolvedController.createProject);
  router.get("/", resolvedController.listProjects);
  router.get(
    "/:projectId/members",
    resolvedController.listProjectMembers,
  );
  router.post(
    "/:projectId/members",
    authentication.requireCsrf,
    resolvedController.addProjectMember,
  );
  router.patch(
    "/:projectId/members/:memberId",
    authentication.requireCsrf,
    resolvedController.updateProjectMemberRole,
  );
  router.delete(
    "/:projectId/members/:memberId",
    authentication.requireCsrf,
    resolvedController.removeProjectMember,
  );
  router.get("/:projectId", resolvedController.getProject);
  router.patch(
    "/:projectId",
    authentication.requireCsrf,
    resolvedController.updateProject,
  );
  router.delete(
    "/:projectId",
    authentication.requireCsrf,
    resolvedController.archiveProject,
  );

  return router;
}

const projectRouter = createProjectRouter();

export default projectRouter;
