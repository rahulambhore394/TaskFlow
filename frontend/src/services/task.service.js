import api from "./api.js";

function toDatePayload(value) {
  if (value === undefined) return undefined;
  if (value === "" || value === null) return null;
  return value;
}

function baseUrl(workspaceId, projectId) {
  return `/workspaces/${workspaceId}/projects/${projectId}/tasks`;
}

export async function listTasks(workspaceId, projectId, filters = {}) {
  const params = {};
  for (const key of [
    "status",
    "priority",
    "assignedTo",
    "createdBy",
    "dueDateFrom",
    "dueDateTo",
    "search",
    "sortBy",
    "sortOrder",
    "page",
    "limit",
  ]) {
    if (filters[key] !== undefined && filters[key] !== "") {
      params[key] = filters[key];
    }
  }

  const response = await api.get(baseUrl(workspaceId, projectId), { params });
  return (
    response.data?.data ?? {
      tasks: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    }
  );
}

export async function getTask(workspaceId, projectId, taskId) {
  const response = await api.get(`${baseUrl(workspaceId, projectId)}/${taskId}`);
  return response.data?.data?.task ?? null;
}

// Note: backend createTaskSchema is strict and accepts only title, description,
// startDate, and dueDate. Priority and assignment use their dedicated endpoints.
export async function createTask(workspaceId, projectId, values) {
  const payload = { title: values.title };
  if (values.description !== undefined) {
    payload.description = values.description;
  }
  const startDate = toDatePayload(values.startDate);
  const dueDate = toDatePayload(values.dueDate);
  if (startDate !== undefined && startDate !== null) payload.startDate = startDate;
  if (dueDate !== undefined && dueDate !== null) payload.dueDate = dueDate;

  const response = await api.post(baseUrl(workspaceId, projectId), payload);
  return response.data?.data?.task;
}

export async function updateTask(workspaceId, projectId, taskId, values) {
  const payload = {};
  if (values.title !== undefined) payload.title = values.title;
  if (values.description !== undefined) payload.description = values.description;
  if (values.priority !== undefined) payload.priority = values.priority;
  const startDate = toDatePayload(values.startDate);
  const dueDate = toDatePayload(values.dueDate);
  if (startDate !== undefined) payload.startDate = startDate;
  if (dueDate !== undefined) payload.dueDate = dueDate;

  const response = await api.patch(
    `${baseUrl(workspaceId, projectId)}/${taskId}`,
    payload,
  );
  return response.data?.data?.task;
}

export async function updateTaskStatus(workspaceId, projectId, taskId, status) {
  const response = await api.patch(
    `${baseUrl(workspaceId, projectId)}/${taskId}/status`,
    { status },
  );
  return response.data?.data?.task;
}

export async function assignTask(workspaceId, projectId, taskId, assignedTo) {
  const response = await api.patch(
    `${baseUrl(workspaceId, projectId)}/${taskId}/assignee`,
    { assignedTo: assignedTo || null },
  );
  return response.data?.data?.task;
}

export async function deleteTask(workspaceId, projectId, taskId) {
  const response = await api.delete(
    `${baseUrl(workspaceId, projectId)}/${taskId}`,
  );
  return response.data?.data;
}

export async function getMyTasks(workspaceId, params = {}) {
  const query = {};
  if (params.section) query.section = params.section;
  if (params.page) query.page = params.page;
  if (params.limit) query.limit = params.limit;

  const response = await api.get(`/workspaces/${workspaceId}/dashboard/my-tasks`, {
    params: query,
  });
  return response.data?.data;
}
