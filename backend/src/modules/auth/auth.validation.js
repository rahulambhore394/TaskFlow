import { Buffer } from "node:buffer";
import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().max(254).email();
const nonEmptyPasswordSchema = z
  .string()
  .refine((password) => password.trim().length > 0, "Password is required.")
  .refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "Password must not exceed 72 UTF-8 bytes.",
  );

export const loginSchema = z
  .object({
    email: emailSchema,
    password: nonEmptyPasswordSchema,
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: nonEmptyPasswordSchema,
    newPassword: z
      .string()
      .min(12, "Password must be at least 12 characters long.")
      .refine(
        (password) => password.trim().length > 0,
        "Password must not contain only whitespace.",
      )
      .refine(
        (password) => Buffer.byteLength(password, "utf8") <= 72,
        "Password must not exceed 72 UTF-8 bytes.",
      ),
  })
  .strict();
