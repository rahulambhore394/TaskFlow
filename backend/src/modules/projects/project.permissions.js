import { WORKSPACE_ROLES } from "../workspaces/workspace.constants.js";
import {
  isActiveProjectAdmin,
  PROJECT_STATUSES,
} from "./project.constants.js";

function isProjectOwner(project, actorId) {
  return (
    project?.owner !== undefined &&
    project?.owner !== null &&
    actorId !== undefined &&
    actorId !== null &&
    String(project.owner) === String(actorId)
  );
}

export function canCreateProject(workspaceRole) {
  return (
    workspaceRole === WORKSPACE_ROLES.ADMIN ||
    workspaceRole === WORKSPACE_ROLES.MANAGER
  );
}

export function canViewProject(
  workspaceRole,
  projectMember,
  project,
  actorId,
) {
  if (project?.status === PROJECT_STATUSES.ARCHIVED) {
    return (
      workspaceRole === WORKSPACE_ROLES.ADMIN ||
      isProjectOwner(project, actorId) ||
      isActiveProjectAdmin(projectMember)
    );
  }
  return (
    workspaceRole === WORKSPACE_ROLES.ADMIN ||
    workspaceRole === WORKSPACE_ROLES.MANAGER ||
    projectMember?.status === "ACTIVE"
  );
}

export function canManageProject(
  workspaceRole,
  projectMember,
  project,
  actorId,
) {
  if (workspaceRole === WORKSPACE_ROLES.ADMIN) return true;
  return (
    isProjectOwner(project, actorId) ||
    isActiveProjectAdmin(projectMember)
  );
}

export function canManageProjectMembers(
  workspaceRole,
  projectMember,
  project,
  actorId,
) {
  return canManageProject(workspaceRole, projectMember, project, actorId);
}

export function canArchiveProject(
  workspaceRole,
  projectMember,
  project,
  actorId,
) {
  return (
    workspaceRole === WORKSPACE_ROLES.ADMIN ||
    (workspaceRole === WORKSPACE_ROLES.MANAGER &&
      canManageProject(workspaceRole, projectMember, project, actorId))
  );
}
