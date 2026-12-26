export const PROJECT_STATUSES = Object.freeze({
  PLANNING: "PLANNING",
  ACTIVE: "ACTIVE",
  COMPLETED: "COMPLETED",
  ARCHIVED: "ARCHIVED",
});

export const PROJECT_MEMBER_ROLES = Object.freeze({
  ADMIN: "PROJECT_ADMIN",
  MEMBER: "PROJECT_MEMBER",
});

export const PROJECT_MEMBER_STATUSES = Object.freeze({
  ACTIVE: "ACTIVE",
  REMOVED: "REMOVED",
});

export function isActiveProjectAdmin(projectMember) {
  return (
    projectMember?.status === PROJECT_MEMBER_STATUSES.ACTIVE &&
    projectMember?.role === PROJECT_MEMBER_ROLES.ADMIN
  );
}
