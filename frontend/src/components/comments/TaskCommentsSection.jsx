import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MessageSquare, Pencil, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { commentSchema } from "../../schemas/comment.schema.js";
import {
  useComments,
  useCreateComment,
  useDeleteComment,
  useUpdateComment,
} from "../../hooks/useComments.js";
import { getErrorMessage } from "../../utils/errors.js";
import { EmptyState, ErrorState } from "../common/index.js";
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  SkeletonLoader,
} from "../ui/index.js";

function formatTimestamp(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return "";
  }
}

export default function TaskCommentsSection({
  workspaceId,
  projectId,
  taskId,
  currentUserId,
  canModerate = false,
  readOnly = false,
}) {
  const commentsQuery = useComments(workspaceId, projectId, taskId, {
    sortOrder: "asc",
    page: 1,
    limit: 50,
  });
  const createComment = useCreateComment(workspaceId, projectId, taskId);
  const updateComment = useUpdateComment(workspaceId, projectId, taskId);
  const deleteComment = useDeleteComment(workspaceId, projectId, taskId);

  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [editError, setEditError] = useState(null);
  const [commentToDelete, setCommentToDelete] = useState(null);
  const [submitError, setSubmitError] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(commentSchema),
    defaultValues: { content: "" },
  });

  const comments = commentsQuery.data?.comments ?? [];

  async function handleAddComment(values) {
    setSubmitError(null);
    try {
      await createComment.mutateAsync(values.content.trim());
      reset({ content: "" });
      toast.success("Comment added.");
    } catch (error) {
      setSubmitError(getErrorMessage(error, "Unable to add comment."));
    }
  }

  function startEdit(comment) {
    setEditingId(comment.id);
    setEditText(comment.content);
    setEditError(null);
  }

  async function handleSaveEdit(commentId) {
    const parsed = commentSchema.safeParse({ content: editText });
    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message ?? "Invalid comment.");
      return;
    }
    setEditError(null);
    try {
      await updateComment.mutateAsync({
        commentId,
        content: parsed.data.content,
      });
      setEditingId(null);
      setEditText("");
      toast.success("Comment updated.");
    } catch (error) {
      setEditError(getErrorMessage(error, "Unable to update comment."));
    }
  }

  async function handleConfirmDelete() {
    if (!commentToDelete) return;
    try {
      await deleteComment.mutateAsync(commentToDelete.id);
      toast.success("Comment deleted.");
      setCommentToDelete(null);
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to delete comment."));
    }
  }

  return (
    <div className="space-y-4">
      {commentsQuery.isLoading ? (
        <SkeletonLoader lines={3} />
      ) : commentsQuery.isError ? (
        <ErrorState
          compact
          message={getErrorMessage(
            commentsQuery.error,
            "Unable to load comments.",
          )}
        />
      ) : comments.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No comments yet"
          description={
            readOnly
              ? "No comments were added to this task."
              : "Start the discussion by leaving a comment below."
          }
          className="py-6"
        />
      ) : (
        <ul className="space-y-3" aria-label="Task comments">
          {comments.map((comment) => {
            const isAuthor =
              Boolean(currentUserId) && comment.author?.id === currentUserId;
            const canEditOrDelete = !readOnly && (isAuthor || canModerate);
            const isEditing = editingId === comment.id;

            return (
              <li
                key={comment.id}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar name={comment.author?.name} size="sm" className="h-7 w-7 text-[10px]" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-slate-900">
                          {comment.author?.name || "Team member"}
                        </span>
                        {comment.editedAt && (
                          <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">
                            Edited
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {formatTimestamp(comment.createdAt)}
                      </p>
                    </div>
                  </div>

                  {canEditOrDelete && !isEditing && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label="Edit comment"
                        onClick={() => startEdit(comment)}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete comment"
                        onClick={() => setCommentToDelete(comment)}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="mt-2.5 space-y-2">
                    <textarea
                      aria-label="Edit comment content"
                      rows={3}
                      value={editText}
                      onChange={(event) => setEditText(event.target.value)}
                      disabled={updateComment.isPending}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-950 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    {editError && (
                      <p role="alert" className="text-xs font-medium text-rose-600">
                        {editError}
                      </p>
                    )}
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={updateComment.isPending}
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        loading={updateComment.isPending}
                        onClick={() => handleSaveEdit(comment.id)}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {comment.content}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!readOnly && (
        <form
          onSubmit={handleSubmit(handleAddComment)}
          noValidate
          className="space-y-2 border-t border-slate-100 pt-3"
        >
          {submitError && <ErrorState compact message={submitError} />}
          <label htmlFor="new-task-comment" className="sr-only">
            Add a comment
          </label>
          <textarea
            id="new-task-comment"
            rows={2}
            placeholder="Write a comment..."
            disabled={createComment.isPending}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-950 placeholder:text-slate-400 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
            {...register("content")}
          />
          {errors.content?.message && (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {errors.content.message}
            </p>
          )}
          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              loading={createComment.isPending}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Post comment
            </Button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={Boolean(commentToDelete)}
        title="Delete comment?"
        description="This comment will be removed from the task conversation."
        confirmLabel="Delete comment"
        loading={deleteComment.isPending}
        onConfirm={handleConfirmDelete}
        onClose={() => setCommentToDelete(null)}
      />
    </div>
  );
}
