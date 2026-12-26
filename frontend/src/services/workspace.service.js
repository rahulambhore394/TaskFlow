import api from "./api.js";

export async function listWorkspaces() {
  const response = await api.get("/workspaces");
  return response.data?.data?.workspaces ?? [];
}

export async function getWorkspace(workspaceId) {
  const response = await api.get(`/workspaces/${workspaceId}`);
  return response.data?.data?.workspace ?? null;
}

export async function createWorkspace({ name, description }) {
  const payload = { name };
  if (description !== undefined && description !== "") {
    payload.description = description;
  }
  const response = await api.post("/workspaces", payload);
  return response.data?.data;
}

export async function updateWorkspace(workspaceId, { name, description }) {
  const payload = {};
  if (name !== undefined) payload.name = name;
  if (description !== undefined) payload.description = description;
  const response = await api.patch(`/workspaces/${workspaceId}`, payload);
  return response.data?.data?.workspace;
}

export async function archiveWorkspace(workspaceId) {
  const response = await api.delete(`/workspaces/${workspaceId}`);
  return response.data?.data;
}

export async function listWorkspaceMembers(workspaceId) {
  const response = await api.get(`/workspaces/${workspaceId}/members`);
  return response.data?.data?.members ?? [];
}

export async function updateWorkspaceMemberRole(workspaceId, memberId, role) {
  const response = await api.patch(
    `/workspaces/${workspaceId}/members/${memberId}`,
    { role },
  );
  return response.data?.data?.member;
}

export async function removeWorkspaceMember(workspaceId, memberId) {
  const response = await api.delete(
    `/workspaces/${workspaceId}/members/${memberId}`,
  );
  return response.data?.data;
}

export async function createWorkspaceInvitation(workspaceId, { email, role }) {
  const response = await api.post(`/workspaces/${workspaceId}/invitations`, {
    email,
    role,
  });
  return response.data?.data;
}

export async function revokeWorkspaceInvitation(workspaceId, invitationId) {
  const response = await api.delete(
    `/workspaces/${workspaceId}/invitations/${invitationId}`,
  );
  return response.data?.data?.invitation;
}

export async function getInvitationDetails(token) {
  const response = await api.get(`/invitations/${encodeURIComponent(token)}`, {
    _skipAuthRefresh: true,
  });
  return response.data?.data?.invitation ?? null;
}

export async function acceptInvitation(token) {
  const response = await api.post(
    `/invitations/${encodeURIComponent(token)}/accept`,
  );
  return response.data?.data;
}
