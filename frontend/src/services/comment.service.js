import api from "./api.js";

function commentsBase(workspaceId, projectId, taskId) {
  return `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments`;
}

export async function listComments(workspaceId, projectId, taskId, params = {}) {
  const query = {
    sortOrder: params.sortOrder ?? "asc",
    page: params.page ?? 1,
    limit: params.limit ?? 50,
  };
  const response = await api.get(commentsBase(workspaceId, projectId, taskId), {
    params: query,
  });
  return (
    response.data?.data ?? {
      comments: [],
      pagination: { page: 1, limit: 50, total: 0, totalPages: 0 },
    }
  );
}

export async function createComment(workspaceId, projectId, taskId, content) {
  const response = await api.post(
    commentsBase(workspaceId, projectId, taskId),
    { content },
  );
  return response.data?.data?.comment;
}

export async function updateComment(
  workspaceId,
  projectId,
  taskId,
  commentId,
  content,
) {
  const response = await api.patch(
    `${commentsBase(workspaceId, projectId, taskId)}/${commentId}`,
    { content },
  );
  return response.data?.data?.comment;
}

export async function deleteComment(workspaceId, projectId, taskId, commentId) {
  const response = await api.delete(
    `${commentsBase(workspaceId, projectId, taskId)}/${commentId}`,
  );
  return response.data?.data;
}
