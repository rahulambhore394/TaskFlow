import { serializeUser } from "../users/user.serializer.js";

function readId(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "object") {
    if (typeof value.toHexString === "function") return value.toHexString();
    return value._id ?? value.id ?? String(value);
  }
  return value;
}

function safeActor(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "object" && (value.name || value.email)) {
    return serializeUser(value);
  }
  const id = readId(value);
  return id === undefined ? null : { id: String(id) };
}

function serializeMetadata(metadata = {}) {
  const result = {};
  for (const key of [
    "changedFields",
    "oldStatus",
    "newStatus",
    "oldPriority",
    "newPriority",
    "oldRole",
    "newRole",
    "role",
    "oldDueDate",
    "newDueDate",
  ]) {
    if (metadata[key] !== undefined) result[key] = metadata[key];
  }
  for (const key of ["oldAssigneeId", "newAssigneeId"]) {
    if (metadata[key] !== undefined) {
      result[key] =
        metadata[key] === null ? null : String(readId(metadata[key]));
    }
  }
  return result;
}

export function serializeActivity(activity, actor = activity?.actor) {
  if (!activity || typeof activity !== "object") return null;
  const id = readId(activity._id ?? activity.id);
  return {
    id: id === undefined ? undefined : String(id),
    workspaceId:
      readId(activity.workspace) === undefined
        ? undefined
        : String(readId(activity.workspace)),
    actor: safeActor(actor),
    action: activity.action,
    entityType: activity.entityType,
    entityId: String(readId(activity.entityId)),
    projectId:
      readId(activity.project) === undefined
        ? null
        : String(readId(activity.project)),
    taskId:
      readId(activity.task) === undefined
        ? null
        : String(readId(activity.task)),
    metadata: serializeMetadata(activity.metadata),
    createdAt: activity.createdAt,
  };
}
