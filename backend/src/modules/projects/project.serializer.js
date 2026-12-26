import { serializeUser } from "../users/user.serializer.js";

function readId(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "object") return value._id ?? value.id;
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

export function serializeProject(project, users = {}) {
  if (!project || typeof project !== "object") return null;
  const id = readId(project._id ?? project.id);
  return {
    id: id === undefined ? undefined : String(id),
    name: project.name,
    description: project.description,
    workspaceId:
      readId(project.workspace) === undefined
        ? undefined
        : String(readId(project.workspace)),
    owner: safeUser(users.owner ?? project.owner),
    createdBy: safeUser(users.createdBy ?? project.createdBy),
    status: project.status,
    startDate: project.startDate ?? null,
    dueDate: project.dueDate ?? null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

export function serializeProjectMember(member, user = member?.user) {
  if (!member || typeof member !== "object") return null;
  const id = readId(member._id ?? member.id);
  return {
    id: id === undefined ? undefined : String(id),
    projectId:
      readId(member.project) === undefined
        ? undefined
        : String(readId(member.project)),
    workspaceId:
      readId(member.workspace) === undefined
        ? undefined
        : String(readId(member.workspace)),
    user: safeUser(user),
    role: member.role,
    status: member.status,
    addedBy:
      readId(member.addedBy) === undefined
        ? null
        : String(readId(member.addedBy)),
    joinedAt: member.joinedAt,
    createdAt: member.createdAt,
    updatedAt: member.updatedAt,
  };
}
