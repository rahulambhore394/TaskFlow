import mongoose from "mongoose";
import { WORKSPACE_ROLES } from "../modules/workspaces/workspace.constants.js";

const sha256HashPattern = /^[a-f\d]{64}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const WorkspaceInvitationSchema = new mongoose.Schema(
  {
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: [emailPattern, "Email must be a valid email address."],
    },
    role: {
      type: String,
      enum: Object.values(WORKSPACE_ROLES),
      required: true,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      select: false,
      match: [sha256HashPattern, "tokenHash must be a SHA-256 hash."],
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true, strict: "throw" },
);

WorkspaceInvitationSchema.index(
  { tokenHash: 1 },
  { unique: true, name: "workspace_invitation_token_unique" },
);
WorkspaceInvitationSchema.index(
  { workspace: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { acceptedAt: null, revokedAt: null },
    name: "workspace_invitation_active_email_unique",
  },
);
WorkspaceInvitationSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: "workspace_invitation_expiration_ttl" },
);
WorkspaceInvitationSchema.index(
  { workspace: 1, invitedBy: 1, acceptedAt: 1, revokedAt: 1 },
  { name: "workspace_invitation_manager_lookup" },
);

const WorkspaceInvitation =
  mongoose.models.WorkspaceInvitation ||
  mongoose.model("WorkspaceInvitation", WorkspaceInvitationSchema);

export default WorkspaceInvitation;
