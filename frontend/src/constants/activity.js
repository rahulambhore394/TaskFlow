export const ACTIVITY_ACTION_LABELS = Object.freeze({
  WORKSPACE_CREATED: "created workspace",
  WORKSPACE_UPDATED: "updated workspace settings",
  WORKSPACE_ARCHIVED: "archived workspace",
  MEMBER_ADDED: "added a workspace member",
  MEMBER_REMOVED: "removed a workspace member",
  MEMBER_ROLE_CHANGED: "changed a workspace member's role",
  INVITATION_CREATED: "created a workspace invitation",
  INVITATION_REVOKED: "revoked a workspace invitation",
  INVITATION_ACCEPTED: "accepted a workspace invitation",
  PROJECT_CREATED: "created a project",
  PROJECT_UPDATED: "updated project details",
  PROJECT_ARCHIVED: "archived a project",
  PROJECT_MEMBER_ADDED: "added a project member",
  PROJECT_MEMBER_REMOVED: "removed a project member",
  PROJECT_MEMBER_ROLE_CHANGED: "changed a project member's role",
  TASK_CREATED: "created a task",
  TASK_UPDATED: "updated a task",
  TASK_STATUS_CHANGED: "changed task status",
  TASK_ASSIGNED: "assigned a task",
  TASK_REASSIGNED: "reassigned a task",
  TASK_DELETED: "deleted a task",
  COMMENT_CREATED: "added a comment",
  COMMENT_UPDATED: "edited a comment",
  COMMENT_DELETED: "deleted a comment",
});

export function formatActivityAction(action) {
  if (typeof action !== "string" || action.trim().length === 0) {
    return "performed an action";
  }
  if (Object.hasOwn(ACTIVITY_ACTION_LABELS, action)) {
    return ACTIVITY_ACTION_LABELS[action];
  }
  // Gracefully humanize unknown future action types without crashing.
  return action.toLowerCase().replaceAll("_", " ");
}

// Strictly allowlist non-sensitive metadata keys matching backend activity.serializer.js.
export function summarizeActivityMetadata(metadata) {
  if (!metadata || typeof metadata !== "object") return [];
  const parts = [];

  if (Array.isArray(metadata.changedFields) && metadata.changedFields.length > 0) {
    parts.push(`Fields: ${metadata.changedFields.join(", ")}`);
  }
  if (metadata.oldStatus && metadata.newStatus) {
    parts.push(`${metadata.oldStatus} → ${metadata.newStatus}`);
  }
  if (metadata.oldPriority && metadata.newPriority) {
    parts.push(`Priority: ${metadata.oldPriority} → ${metadata.newPriority}`);
  }
  if (metadata.oldRole && metadata.newRole) {
    parts.push(`Role: ${metadata.oldRole} → ${metadata.newRole}`);
  } else if (metadata.role) {
    parts.push(`Role: ${metadata.role}`);
  }

  return parts;
}
