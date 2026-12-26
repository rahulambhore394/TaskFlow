import api from "./api.js";

function toDatePayload(value) {
  if (value === undefined) return undefined;
  if (value === "" || value === null) return null;
  return value;
}

export async function listProjects(workspaceId, filters = {}) {
  const params = {};
  if (filters.page) params.page = filters.page;
  if (filters.limit) params.limit = filters.limit;
  if (filters.search) params.search = filters.search;
  if (filters.status) params.status = filters.status;
  if (filters.sortBy) params.sortBy = filters.sortBy;
  if (filters.sortOrder) params.sortOrder = filters.sortOrder;

  const response = await api.get(`/workspaces/${workspaceId}/projects`, {
    params,
  });
  return (
    response.data?.data ?? {
      projects: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    }
  );
}

export async function getProject(workspaceId, projectId) {
  const response = await api.get(
    `/workspaces/${workspaceId}/projects/${projectId}`,
  );
  return response.data?.data?.project ?? null;
}

export async function createProject(workspaceId, values) {
  const payload = {
    name: values.name,
  };
  if (values.description !== undefined) {
    payload.description = values.description;
  }
  const startDate = toDatePayload(values.startDate);
  const dueDate = toDatePayload(values.dueDate);
  if (startDate !== undefined && startDate !== null) payload.startDate = startDate;
  if (dueDate !== undefined && dueDate !== null) payload.dueDate = dueDate;

  const response = await api.post(`/workspaces/${workspaceId}/projects`, payload);
  return response.data?.data;
}

export async function updateProject(workspaceId, projectId, values) {
  const payload = {};
  if (values.name !== undefined) payload.name = values.name;
  if (values.description !== undefined) payload.description = values.description;
  if (values.status !== undefined) payload.status = values.status;
  const startDate = toDatePayload(values.startDate);
  const dueDate = toDatePayload(values.dueDate);
  if (startDate !== undefined) payload.startDate = startDate;
  if (dueDate !== undefined) payload.dueDate = dueDate;

  const response = await api.patch(
    `/workspaces/${workspaceId}/projects/${projectId}`,
    payload,
  );
  return response.data?.data?.project;
}

export async function archiveProject(workspaceId, projectId) {
  const response = await api.delete(
    `/workspaces/${workspaceId}/projects/${projectId}`,
  );
  return response.data?.data?.project;
}

export async function listProjectMembers(workspaceId, projectId) {
  const response = await api.get(
    `/workspaces/${workspaceId}/projects/${projectId}/members`,
  );
  return response.data?.data?.members ?? [];
}

export async function addProjectMember(workspaceId, projectId, { userId, role }) {
  const response = await api.post(
    `/workspaces/${workspaceId}/projects/${projectId}/members`,
    { userId, role },
  );
  return response.data?.data?.member;
}

export async function updateProjectMemberRole(
  workspaceId,
  projectId,
  memberId,
  role,
) {
  const response = await api.patch(
    `/workspaces/${workspaceId}/projects/${projectId}/members/${memberId}`,
    { role },
  );
  return response.data?.data?.member;
}

export async function removeProjectMember(workspaceId, projectId, memberId) {
  const response = await api.delete(
    `/workspaces/${workspaceId}/projects/${projectId}/members/${memberId}`,
  );
  return response.data?.data;
}
