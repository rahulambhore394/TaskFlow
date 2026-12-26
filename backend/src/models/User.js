import mongoose from "mongoose";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const bcryptHashPattern =
  /^\$2[aby]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;

export const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: [emailPattern, "Email must be a valid email address."],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
      match: [bcryptHashPattern, "passwordHash must be a bcrypt hash."],
    },
    status: {
      type: String,
      enum: ["ACTIVE", "DISABLED"],
      default: "ACTIVE",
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
      select: false,
    },
  },
  { timestamps: true },
);

UserSchema.index({ email: 1 }, { unique: true, name: "user_email_unique" });

const User = mongoose.models.User || mongoose.model("User", UserSchema);

export default User;
