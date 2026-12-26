import mongoose from "mongoose";

export const COMMENT_CONTENT_MAX_LENGTH = 5000;

export const CommentSchema = new mongoose.Schema(
  {
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      immutable: true,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      immutable: true,
    },
    task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Task",
      required: true,
      immutable: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: COMMENT_CONTENT_MAX_LENGTH,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
      select: false,
    },
  },
  { timestamps: true, strict: "throw" },
);

CommentSchema.index(
  { workspace: 1, project: 1, task: 1, deletedAt: 1, createdAt: 1 },
  { name: "comment_workspace_project_task_created" },
);
CommentSchema.index(
  { workspace: 1, task: 1, createdAt: -1 },
  { name: "comment_workspace_task_created" },
);
CommentSchema.index(
  { workspace: 1, author: 1, createdAt: -1 },
  { name: "comment_workspace_author_created" },
);

const Comment =
  mongoose.models.Comment || mongoose.model("Comment", CommentSchema);

export default Comment;
