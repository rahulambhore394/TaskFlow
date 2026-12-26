import mongoose from "mongoose";
import { PROJECT_STATUSES } from "../modules/projects/project.constants.js";

export const ProjectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      immutable: true,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: Object.values(PROJECT_STATUSES),
      default: PROJECT_STATUSES.PLANNING,
      required: true,
    },
    startDate: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    initializing: {
      type: Boolean,
      default: false,
      select: false,
    },
    membershipMutationLock: {
      type: String,
      default: null,
      select: false,
    },
  },
  { timestamps: true, strict: "throw" },
);

ProjectSchema.pre("validate", function validateDateRange() {
  if (this.startDate && this.dueDate && this.dueDate < this.startDate) {
    this.invalidate("dueDate", "dueDate must not precede startDate.");
  }
});

ProjectSchema.index(
  { workspace: 1, createdAt: -1 },
  { name: "project_workspace_created" },
);
ProjectSchema.index(
  { workspace: 1, updatedAt: -1 },
  { name: "project_workspace_updated" },
);
ProjectSchema.index(
  { workspace: 1, status: 1, createdAt: -1 },
  { name: "project_workspace_status_created" },
);
ProjectSchema.index(
  { workspace: 1, owner: 1, createdAt: -1 },
  { name: "project_workspace_owner_created" },
);
ProjectSchema.index(
  { workspace: 1, dueDate: 1 },
  { name: "project_workspace_due_date" },
);

const Project =
  mongoose.models.Project || mongoose.model("Project", ProjectSchema);

export default Project;
