import mongoose from "mongoose";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const WorkspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 120,
      match: [slugPattern, "slug must be URL-safe."],
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    archivedAt: {
      type: Date,
      default: null,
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

WorkspaceSchema.index({ slug: 1 }, { unique: true, name: "workspace_slug_unique" });
WorkspaceSchema.index(
  { owner: 1, archivedAt: 1, createdAt: -1 },
  { name: "workspace_owner_archive_created" },
);

const Workspace =
  mongoose.models.Workspace ||
  mongoose.model("Workspace", WorkspaceSchema);

export default Workspace;
