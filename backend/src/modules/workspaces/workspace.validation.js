import { z } from "zod";
import { WORKSPACE_ROLES } from "./workspace.constants.js";

const nameSchema = z.string().trim().min(1).max(100);
const descriptionSchema = z.string().trim().max(2000);
const roleSchema = z.enum(Object.values(WORKSPACE_ROLES));
const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier.");

export const createWorkspaceSchema = z
  .object({
    name: nameSchema,
    description: descriptionSchema.optional(),
  })
  .strict();

export const updateWorkspaceSchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one workspace field must be provided.",
  });

export const updateMemberRoleSchema = z
  .object({ role: roleSchema })
  .strict();

export const createInvitationSchema = z
  .object({
    email: z.string().trim().toLowerCase().max(254).email(),
    role: roleSchema,
  })
  .strict();

export const workspaceIdSchema = objectIdSchema;
export const memberIdSchema = objectIdSchema;
export const invitationIdSchema = objectIdSchema;
export const invitationTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, "Invalid invitation.");
