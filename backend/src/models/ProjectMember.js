import mongoose from "mongoose";
import {
  PROJECT_MEMBER_ROLES,
  PROJECT_MEMBER_STATUSES,
} from "../modules/projects/project.constants.js";

export const ProjectMemberSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      immutable: true,
    },
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      immutable: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    role: {
      type: String,
      enum: Object.values(PROJECT_MEMBER_ROLES),
      required: true,
      default: PROJECT_MEMBER_ROLES.MEMBER,
    },
    status: {
      type: String,
      enum: Object.values(PROJECT_MEMBER_STATUSES),
      required: true,
      default: PROJECT_MEMBER_STATUSES.ACTIVE,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true, strict: "throw" },
);

ProjectMemberSchema.index(
  { project: 1, user: 1 },
  { unique: true, name: "project_member_unique" },
);
ProjectMemberSchema.index(
  { workspace: 1, project: 1, status: 1, role: 1 },
  { name: "project_member_workspace_project_status_role" },
);
ProjectMemberSchema.index(
  { workspace: 1, user: 1, status: 1 },
  { name: "project_member_workspace_user_status" },
);

const ProjectMember =
  mongoose.models.ProjectMember ||
  mongoose.model("ProjectMember", ProjectMemberSchema);

export default ProjectMember;
