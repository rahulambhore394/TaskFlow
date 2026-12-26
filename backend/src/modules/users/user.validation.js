import { Buffer } from "node:buffer";
import { z } from "zod";

const nameSchema = z.string().trim().min(1).max(100);
const emailSchema = z.string().trim().toLowerCase().max(254).email();
const passwordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters long.")
  .refine(
    (password) => password.trim().length > 0,
    "Password must not contain only whitespace.",
  )
  .refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "Password must not exceed 72 UTF-8 bytes.",
  );

export const createUserSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();

export const updateUserProfileSchema = z
  .object({
    name: nameSchema.optional(),
  })
  .strict()
  .refine((profile) => Object.keys(profile).length > 0, {
    message: "At least one profile field must be provided.",
  });
