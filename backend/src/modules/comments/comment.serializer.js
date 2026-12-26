import { serializeUser } from "../users/user.serializer.js";

function id(value) {
  return value == null ? null : String(value?._id ?? value?.id ?? value);
}

export function serializeComment(comment, author = comment?.author) {
  if (!comment || typeof comment !== "object") return null;
  return {
    id: id(comment._id ?? comment.id),
    workspaceId: id(comment.workspace),
    projectId: id(comment.project),
    taskId: id(comment.task),
    author: author && typeof author === "object" ? serializeUser(author) : null,
    content: comment.content,
    editedAt: comment.editedAt ?? null,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
}
