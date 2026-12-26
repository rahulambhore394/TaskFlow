import { z } from "zod";

const encoder = new TextEncoder();

function utf8ByteLength(value) {
  return encoder.encode(value).length;
}

const emailField = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .max(254, "Email must be 254 characters or fewer.")
  .email("Enter a valid email address.");

export const loginSchema = z.object({
  email: emailField,
  password: z
    .string()
    .refine((value) => value.trim().length > 0, "Password is required.")
    .refine(
      (value) => utf8ByteLength(value) <= 72,
      "Password must not exceed 72 UTF-8 bytes.",
    ),
});

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Full name is required.")
      .max(100, "Name must be 100 characters or fewer."),
    email: emailField,
    password: z
      .string()
      .min(12, "Password must be at least 12 characters long.")
      .refine(
        (value) => value.trim().length > 0,
        "Password must not contain only whitespace.",
      )
      .refine(
        (value) => utf8ByteLength(value) <= 72,
        "Password must not exceed 72 UTF-8 bytes.",
      ),
    confirmPassword: z.string().min(1, "Please confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });
