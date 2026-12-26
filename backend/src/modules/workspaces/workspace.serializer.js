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

export function serializeWorkspace(workspace) {
  if (!workspace || typeof workspace !== "object") return null;
  const id = readId(workspace._id ?? workspace.id);
  return {
    id: id === undefined ? undefined : String(id),
    name: workspace.name,
    slug: workspace.slug,
    description: workspace.description,
    owner: safeUser(workspace.owner),
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
  };
}

export function serializeWorkspaceMember(member, user = member?.user) {
  if (!member || typeof member !== "object") return null;
  const id = readId(member._id ?? member.id);
  const workspaceId = readId(member.workspace);
  const invitedById = readId(member.invitedBy);
  return {
    id: id === undefined ? undefined : String(id),
    workspaceId:
      workspaceId === undefined ? undefined : String(workspaceId),
    user: safeUser(user),
    role: member.role,
    status: member.status,
    joinedAt: member.joinedAt,
    invitedBy:
      invitedById === undefined ? null : String(invitedById),
    createdAt: member.createdAt,
    updatedAt: member.updatedAt,
  };
}

export function serializeWorkspaceInvitation(invitation, workspace) {
  if (!invitation || typeof invitation !== "object") return null;
  const id = readId(invitation._id ?? invitation.id);
  const workspaceId = readId(invitation.workspace);
  return {
    id: id === undefined ? undefined : String(id),
    workspace: workspace
      ? serializeWorkspace(workspace)
      : workspaceId === undefined
        ? null
        : { id: String(workspaceId) },
    email: invitation.email,
    role: invitation.role,
    invitedBy:
      readId(invitation.invitedBy) === undefined
        ? null
        : String(readId(invitation.invitedBy)),
    expiresAt: invitation.expiresAt,
    acceptedAt: invitation.acceptedAt,
    revokedAt: invitation.revokedAt,
    createdAt: invitation.createdAt,
    updatedAt: invitation.updatedAt,
  };
}
