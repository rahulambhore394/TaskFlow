import {
  PROJECT_MEMBER_ROLES,
  PROJECT_STATUSES,
  WORKSPACE_ROLES,
} from "../constants/domain.js";

function readId(value) {
  if (value == null) return null;
  if (typeof value === "object") return value.id ?? value._id ?? null;
  return String(value);
}

export function canManageWorkspaceSettings(role) {
  return role === WORKSPACE_ROLES.ADMIN;
}

export function canArchiveWorkspace(role) {
  return role === WORKSPACE_ROLES.ADMIN;
}

export function canManageWorkspaceMembers(role) {
  return role === WORKSPACE_ROLES.ADMIN;
}

export function canInviteToWorkspace(role) {
  return role === WORKSPACE_ROLES.ADMIN || role === WORKSPACE_ROLES.MANAGER;
}

export function getAllowedInviteRoles(actorRole) {
  if (actorRole === WORKSPACE_ROLES.ADMIN) {
    return [
      WORKSPACE_ROLES.MEMBER,
      WORKSPACE_ROLES.MANAGER,
      WORKSPACE_ROLES.ADMIN,
    ];
  }
  if (actorRole === WORKSPACE_ROLES.MANAGER) {
    return [WORKSPACE_ROLES.MEMBER];
  }
  return [];
}

export function canRevokeWorkspaceInvitation(actorRole, invitedBy, actorId) {
  if (actorRole === WORKSPACE_ROLES.ADMIN) return true;
  return (
    actorRole === WORKSPACE_ROLES.MANAGER &&
    Boolean(actorId) &&
    readId(invitedBy) === String(actorId)
  );
}

export function canCreateProject(workspaceRole) {
  return (
    workspaceRole === WORKSPACE_ROLES.ADMIN ||
    workspaceRole === WORKSPACE_ROLES.MANAGER
  );
}

export function isActiveProjectAdmin(projectMember) {
  return (
    projectMember?.status === "ACTIVE" &&
    projectMember?.role === PROJECT_MEMBER_ROLES.ADMIN
  );
}

export function canManageProject(workspaceRole, projectMember, project, actorId) {
  if (project?.status === PROJECT_STATUSES.ARCHIVED) return false;
  if (workspaceRole === WORKSPACE_ROLES.ADMIN) return true;
  const isOwner =
    Boolean(actorId) && readId(project?.owner) === String(actorId);
  return isOwner || isActiveProjectAdmin(projectMember);
}

export function canArchiveProject(workspaceRole, projectMember, project, actorId) {
  if (project?.status === PROJECT_STATUSES.ARCHIVED) return false;
  if (workspaceRole === WORKSPACE_ROLES.ADMIN) return true;
  return (
    workspaceRole === WORKSPACE_ROLES.MANAGER &&
    canManageProject(workspaceRole, projectMember, project, actorId)
  );
}

export function isWorkspaceOwner(workspace, userId) {
  return Boolean(userId) && readId(workspace?.owner) === String(userId);
}

export function isProjectOwner(project, userId) {
  return Boolean(userId) && readId(project?.owner) === String(userId);
}

export function canManageProjectTasks(
  workspaceRole,
  projectMember,
  project,
  actorId,
) {
  return canManageProject(workspaceRole, projectMember, project, actorId);
}

export function canUpdateTaskStatus(
  workspaceRole,
  projectMember,
  project,
  actorId,
  task,
) {
  if (project?.status === PROJECT_STATUSES.ARCHIVED) return false;
  if (canManageProjectTasks(workspaceRole, projectMember, project, actorId)) {
    return true;
  }
  return (
    projectMember?.status === "ACTIVE" &&
    Boolean(actorId) &&
    readId(projectMember.user) === String(actorId) &&
    readId(task?.assignedTo) === String(actorId)
  );
}
