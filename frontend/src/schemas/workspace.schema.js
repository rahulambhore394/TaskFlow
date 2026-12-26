import { z } from "zod";
import { WORKSPACE_ROLES } from "../constants/domain.js";

const nameField = z
  .string()
  .trim()
  .min(1, "Workspace name is required.")
  .max(100, "Workspace name must be 100 characters or fewer.");

const descriptionField = z
  .string()
  .trim()
  .max(2000, "Description must be 2,000 characters or fewer.");

export const createWorkspaceSchema = z.object({
  name: nameField,
  description: descriptionField.optional(),
});

export const updateWorkspaceSchema = z.object({
  name: nameField,
  description: descriptionField.optional(),
});

export const createInvitationSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email address is required.")
    .max(254, "Email must be 254 characters or fewer.")
    .email("Enter a valid email address."),
  role: z.enum(Object.values(WORKSPACE_ROLES)),
});
