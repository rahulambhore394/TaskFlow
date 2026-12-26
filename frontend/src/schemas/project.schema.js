import { z } from "zod";
import {
  PROJECT_MEMBER_ROLES,
  PROJECT_STATUSES,
} from "../constants/domain.js";

const projectNameField = z
  .string()
  .trim()
  .min(1, "Project name is required.")
  .max(100, "Project name must be 100 characters or fewer.");

const projectDescriptionField = z
  .string()
  .trim()
  .max(2000, "Description must be 2,000 characters or fewer.");

const optionalDateString = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value),
    "Use YYYY-MM-DD date format.",
  );

function validDateRange(values) {
  if (!values.startDate || !values.dueDate) return true;
  return values.dueDate >= values.startDate;
}

export const createProjectSchema = z
  .object({
    name: projectNameField,
    description: projectDescriptionField.optional(),
    startDate: optionalDateString.optional(),
    dueDate: optionalDateString.optional(),
  })
  .refine(validDateRange, {
    path: ["dueDate"],
    message: "Due date must not precede start date.",
  });

export const updateProjectSchema = z
  .object({
    name: projectNameField,
    description: projectDescriptionField.optional(),
    status: z.enum([
      PROJECT_STATUSES.PLANNING,
      PROJECT_STATUSES.ACTIVE,
      PROJECT_STATUSES.COMPLETED,
    ]),
    startDate: optionalDateString.optional(),
    dueDate: optionalDateString.optional(),
  })
  .refine(validDateRange, {
    path: ["dueDate"],
    message: "Due date must not precede start date.",
  });

export const addProjectMemberSchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i, "Select a valid workspace member."),
  role: z.enum(Object.values(PROJECT_MEMBER_ROLES)),
});
