import mongoose from "mongoose";
import {
  MEMBERSHIP_STATUSES,
  WORKSPACE_ROLES,
} from "../modules/workspaces/workspace.constants.js";

export const WorkspaceMemberSchema = new mongoose.Schema(
  {
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: Object.values(WORKSPACE_ROLES),
      required: true,
      default: WORKSPACE_ROLES.MEMBER,
    },
    status: {
      type: String,
      enum: Object.values(MEMBERSHIP_STATUSES),
      required: true,
      default: MEMBERSHIP_STATUSES.ACTIVE,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true, strict: "throw" },
);

WorkspaceMemberSchema.index(
  { workspace: 1, user: 1 },
  { unique: true, name: "workspace_member_unique" },
);
WorkspaceMemberSchema.index(
  { user: 1, status: 1 },
  { name: "workspace_member_user_status" },
);
WorkspaceMemberSchema.index(
  { workspace: 1, status: 1, role: 1 },
  { name: "workspace_member_role_status" },
);

const WorkspaceMember =
  mongoose.models.WorkspaceMember ||
  mongoose.model("WorkspaceMember", WorkspaceMemberSchema);

export default WorkspaceMember;
