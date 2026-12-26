export const WORKSPACE_ROLES = Object.freeze({
  ADMIN: "ADMIN",
  MANAGER: "MANAGER",
  MEMBER: "MEMBER",
});

export const MEMBERSHIP_STATUSES = Object.freeze({
  ACTIVE: "ACTIVE",
  PENDING: "PENDING",
  REMOVED: "REMOVED",
});

export const WORKSPACE_PERMISSIONS = Object.freeze({
  ADMIN: Object.freeze([
    "viewWorkspace",
    "viewMembers",
    "manageSettings",
    "archiveWorkspace",
    "manageMembers",
    "inviteMembers",
    "manageInvitations",
  ]),
  MANAGER: Object.freeze([
    "viewWorkspace",
    "viewMembers",
    "inviteMembers",
    "manageOwnInvitations",
  ]),
  MEMBER: Object.freeze(["viewWorkspace", "viewMembers"]),
});

export function hasWorkspacePermission(role, permission) {
  return WORKSPACE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function canInviteRole(actorRole, inviteRole) {
  if (!Object.values(WORKSPACE_ROLES).includes(inviteRole)) return false;
  if (actorRole === WORKSPACE_ROLES.ADMIN) return true;
  return (
    actorRole === WORKSPACE_ROLES.MANAGER &&
    inviteRole === WORKSPACE_ROLES.MEMBER
  );
}

export function canRevokeInvitation(actorRole, invitedBy, actorId) {
  if (actorRole === WORKSPACE_ROLES.ADMIN) return true;
  return (
    actorRole === WORKSPACE_ROLES.MANAGER &&
    String(invitedBy) === String(actorId)
  );
}
