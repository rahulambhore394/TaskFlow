import { serializeUser } from "../users/user.serializer.js";

function readId(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "object") {
    if (typeof value.toHexString === "function") return value.toHexString();
    return value._id ?? value.id ?? String(value);
  }
  return value;
}

function safeUser(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "object" && (value.name || value.email)) {
    return serializeUser(value);
  }
  const id = readId(value);
  return id === undefined ? null : { id: String(id) };
}

export function serializeTask(task, users = {}) {
  if (!task || typeof task !== "object") return null;
  const id = readId(task._id ?? task.id);
  return {
    id: id === undefined ? undefined : String(id),
    title: task.title,
    description: task.description,
    workspaceId:
      readId(task.workspace) === undefined
        ? undefined
        : String(readId(task.workspace)),
    projectId:
      readId(task.project) === undefined ? undefined : String(readId(task.project)),
    status: task.status,
    priority: task.priority,
    assignedTo: safeUser(users.assignedTo ?? task.assignedTo),
    createdBy: safeUser(users.createdBy ?? task.createdBy),
    startDate: task.startDate ?? null,
    dueDate: task.dueDate ?? null,
    completedAt: task.completedAt ?? null,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}
