import mongoose from "mongoose";
import {
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TITLE_MAX_LENGTH,
} from "../modules/tasks/task.constants.js";

export const TaskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: TASK_TITLE_MAX_LENGTH,
    },
    description: {
      type: String,
      trim: true,
      maxlength: TASK_DESCRIPTION_MAX_LENGTH,
      default: "",
    },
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
    status: {
      type: String,
      enum: Object.values(TASK_STATUSES),
      required: true,
      default: TASK_STATUSES.TODO,
    },
    priority: {
      type: String,
      enum: Object.values(TASK_PRIORITIES),
      required: true,
      default: TASK_PRIORITIES.MEDIUM,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    startDate: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    completedAt: {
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

TaskSchema.pre("validate", function validateDateRange() {
  if (this.startDate && this.dueDate && this.dueDate < this.startDate) {
    this.invalidate("dueDate", "dueDate must not precede startDate.");
  }
});

TaskSchema.index(
  { workspace: 1, project: 1, deletedAt: 1, createdAt: -1 },
  { name: "task_workspace_project_created" },
);
TaskSchema.index(
  { project: 1, status: 1, deletedAt: 1, createdAt: -1 },
  { name: "task_project_status_created" },
);
TaskSchema.index(
  { project: 1, priority: 1, deletedAt: 1, createdAt: -1 },
  { name: "task_project_priority_created" },
);
TaskSchema.index(
  { workspace: 1, project: 1, assignedTo: 1, deletedAt: 1 },
  { name: "task_workspace_project_assignee" },
);
TaskSchema.index(
  { workspace: 1, project: 1, createdBy: 1, deletedAt: 1 },
  { name: "task_workspace_project_creator" },
);
TaskSchema.index(
  { workspace: 1, project: 1, dueDate: 1, deletedAt: 1 },
  { name: "task_workspace_project_due_date" },
);
TaskSchema.index(
  { workspace: 1, deletedAt: 1, status: 1, dueDate: 1 },
  { name: "task_workspace_status_due_date" },
);
TaskSchema.index(
  { workspace: 1, assignedTo: 1, deletedAt: 1, updatedAt: -1 },
  { name: "task_workspace_assignee_updated" },
);

const Task = mongoose.models.Task || mongoose.model("Task", TaskSchema);

export default Task;
