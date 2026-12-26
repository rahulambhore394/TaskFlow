import mongoose from "mongoose";

const sha256HashPattern = /^[a-f\d]{64}$/i;

export const AuthSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    familyId: {
      type: String,
      required: true,
    },
    authRevision: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "authRevision must be a safe integer.",
      },
    },
    refreshTokenHash: {
      type: String,
      required: true,
      select: false,
      match: [sha256HashPattern, "refreshTokenHash must be a SHA-256 hash."],
    },
    usedRefreshTokenHashes: {
      type: [String],
      default: [],
      select: false,
      validate: {
        validator: (hashes) => hashes.every((hash) => sha256HashPattern.test(hash)),
        message: "Used refresh-token values must be SHA-256 hashes.",
      },
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

AuthSessionSchema.index(
  { refreshTokenHash: 1 },
  { unique: true, name: "auth_session_refresh_hash_unique" },
);
AuthSessionSchema.index(
  { usedRefreshTokenHashes: 1 },
  { name: "auth_session_used_refresh_hashes" },
);
AuthSessionSchema.index(
  { userId: 1, revokedAt: 1 },
  { name: "auth_session_user_revocation" },
);
AuthSessionSchema.index(
  { familyId: 1, revokedAt: 1 },
  { name: "auth_session_family_revocation" },
);
AuthSessionSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: "auth_session_expiration_ttl" },
);

const AuthSession =
  mongoose.models.AuthSession ||
  mongoose.model("AuthSession", AuthSessionSchema);

export default AuthSession;
