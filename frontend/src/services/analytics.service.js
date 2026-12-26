import api from "./api.js";

export async function getDashboardOverview(workspaceId) {
  const response = await api.get(
    `/workspaces/${workspaceId}/dashboard/overview`,
  );
  return response.data?.data;
}

export async function getRecentActivity(workspaceId, params = {}) {
  const query = {};
  if (params.projectId) query.projectId = params.projectId;
  if (params.action) query.action = params.action;
  if (params.page) query.page = params.page;
  if (params.limit) query.limit = params.limit;

  const response = await api.get(
    `/workspaces/${workspaceId}/dashboard/recent-activity`,
    { params: query },
  );
  return response.data?.data;
}

export async function getUpcomingDeadlines(workspaceId, params = {}) {
  const query = {};
  if (params.projectId) query.projectId = params.projectId;
  if (params.assigneeId) query.assigneeId = params.assigneeId;
  if (params.bucket) query.bucket = params.bucket;
  if (params.page) query.page = params.page;
  if (params.limit) query.limit = params.limit;

  const response = await api.get(
    `/workspaces/${workspaceId}/dashboard/upcoming-deadlines`,
    { params: query },
  );
  return response.data?.data;
}

export async function getTaskAnalytics(workspaceId, filters = {}) {
  const params = {};
  for (const key of [
    "projectId",
    "assigneeId",
    "status",
    "priority",
    "dateFrom",
    "dateTo",
  ]) {
    if (filters[key]) params[key] = filters[key];
  }

  const response = await api.get(
    `/workspaces/${workspaceId}/analytics/tasks`,
    { params },
  );
  return response.data?.data;
}

export async function getProjectAnalytics(workspaceId, params = {}) {
  const query = {};
  if (params.page) query.page = params.page;
  if (params.limit) query.limit = params.limit;
  if (params.sortBy) query.sortBy = params.sortBy;
  if (params.sortOrder) query.sortOrder = params.sortOrder;

  const response = await api.get(
    `/workspaces/${workspaceId}/analytics/projects`,
    { params: query },
  );
  return response.data?.data;
}
