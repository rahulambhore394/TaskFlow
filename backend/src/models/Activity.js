import mongoose from "mongoose";
import {
  ACTIVITY_ACTION_ENTITY_TYPES,
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  ACTIVITY_METADATA_BY_ACTION,
  ACTIVITY_METADATA_FIELDS,
} from "../modules/activities/activity.constants.js";

const metadataSchema = new mongoose.Schema(
  {
    changedFields: {
      type: [String],
      enum: ACTIVITY_METADATA_FIELDS.changedFields,
      default: undefined,
    },
    oldStatus: {
      type: String,
      enum: ACTIVITY_METADATA_FIELDS.oldStatus,
    },
    newStatus: {
      type: String,
      enum: ACTIVITY_METADATA_FIELDS.newStatus,
    },
    oldPriority: {
      type: String,
      enum: ACTIVITY_METADATA_FIELDS.oldPriority,
    },
    newPriority: {
      type: String,
      enum: ACTIVITY_METADATA_FIELDS.newPriority,
    },
    oldRole: {
      type: String,
      enum: ACTIVITY_METADATA_FIELDS.oldRole,
    },
    newRole: {
      type: String,
      enum: ACTIVITY_METADATA_FIELDS.newRole,
    },
    role: {
      type: String,
      enum: ACTIVITY_METADATA_FIELDS.role,
    },
    oldAssigneeId: {
      type: mongoose.Schema.Types.ObjectId,
      default: undefined,
    },
    newAssigneeId: {
      type: mongoose.Schema.Types.ObjectId,
      default: undefined,
    },
    oldDueDate: {
      type: Date,
      default: undefined,
    },
    newDueDate: {
      type: Date,
      default: undefined,
    },
  },
  { _id: false, strict: "throw" },
);

export const ActivitySchema = new mongoose.Schema(
  {
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      immutable: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      immutable: true,
    },
    action: {
      type: String,
      enum: Object.values(ACTIVITY_ACTIONS),
      required: true,
      immutable: true,
    },
    entityType: {
      type: String,
      enum: Object.values(ACTIVITY_ENTITY_TYPES),
      required: true,
      immutable: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      default: null,
      immutable: true,
    },
    task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Task",
      default: null,
      immutable: true,
    },
    metadata: {
      type: metadataSchema,
      default: () => ({}),
      immutable: true,
    },
  },
  { timestamps: true, strict: "throw" },
);

ActivitySchema.index(
  { workspace: 1, createdAt: -1 },
  { name: "activity_workspace_created" },
);
ActivitySchema.index(
  { workspace: 1, project: 1, createdAt: -1 },
  { name: "activity_project_created" },
);
ActivitySchema.index(
  { workspace: 1, task: 1, createdAt: -1 },
  { name: "activity_task_created" },
);
ActivitySchema.index(
  { workspace: 1, actor: 1, createdAt: -1 },
  { name: "activity_actor_created" },
);
ActivitySchema.index(
  { workspace: 1, action: 1, createdAt: -1 },
  { name: "activity_workspace_action_created" },
);

ActivitySchema.pre("validate", function validateActivityScope() {
  if (ACTIVITY_ACTION_ENTITY_TYPES[this.action] !== this.entityType) {
    this.invalidate("entityType", "Activity action and entity type do not match.");
  }
  if (
    [
      ACTIVITY_ENTITY_TYPES.PROJECT,
      ACTIVITY_ENTITY_TYPES.TASK,
      ACTIVITY_ENTITY_TYPES.COMMENT,
    ].includes(this.entityType) &&
    !this.project
  ) {
    this.invalidate("project", "Project-scoped activity requires a project.");
  }
  if (
    [ACTIVITY_ENTITY_TYPES.TASK, ACTIVITY_ENTITY_TYPES.COMMENT].includes(
      this.entityType,
    ) &&
    !this.task
  ) {
    this.invalidate("task", "Task-scoped activity requires a task.");
  }
  if (
    this.action?.startsWith("PROJECT_MEMBER_") &&
    !this.project
  ) {
    this.invalidate("project", "Project membership activity requires a project.");
  }
  const allowedMetadata = ACTIVITY_METADATA_BY_ACTION[this.action] ?? [];
  for (const field of Object.keys(this.metadata?.toObject?.() ?? {})) {
    if (!allowedMetadata.includes(field)) {
      this.invalidate(`metadata.${field}`, "Metadata field is not allowed.");
    }
  }
});

const Activity =
  mongoose.models.Activity || mongoose.model("Activity", ActivitySchema);

export default Activity;
