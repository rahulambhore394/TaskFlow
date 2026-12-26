import api from "./api.js";

function cleanParams(params = {}) {
  const query = {};
  for (const key of ["action", "entityType", "actor", "from", "to", "sortOrder", "page", "limit"]) {
    if (params[key] !== undefined && params[key] !== "") {
      query[key] = params[key];
    }
  }
  return query;
}

const EMPTY_RESPONSE = {
  activities: [],
  pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
};

export async function listWorkspaceActivities(workspaceId, params = {}) {
  const response = await api.get(`/workspaces/${workspaceId}/activity`, {
    params: cleanParams(params),
  });
  return response.data?.data ?? EMPTY_RESPONSE;
}

export async function listProjectActivities(workspaceId, projectId, params = {}) {
  const response = await api.get(
    `/workspaces/${workspaceId}/projects/${projectId}/activity`,
    { params: cleanParams(params) },
  );
  return response.data?.data ?? EMPTY_RESPONSE;
}

export async function listTaskActivities(
  workspaceId,
  projectId,
  taskId,
  params = {},
) {
  const response = await api.get(
    `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/activity`,
    { params: cleanParams(params) },
  );
  return response.data?.data ?? EMPTY_RESPONSE;
}
