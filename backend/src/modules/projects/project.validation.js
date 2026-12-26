import { z } from "zod";
import {
  PROJECT_MEMBER_ROLES,
  PROJECT_STATUSES,
} from "./project.constants.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier.");
const nameSchema = z.string().trim().min(1).max(100);
const descriptionSchema = z.string().trim().max(2000);
const projectStatusSchema = z.enum(Object.values(PROJECT_STATUSES));
const projectMemberRoleSchema = z.enum(
  Object.values(PROJECT_MEMBER_ROLES),
);
const isoDateSchema = z.union([
  z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`)),
  z
    .iso.datetime({ offset: true })
    .transform((value) => new Date(value)),
]);
const optionalDateSchema = isoDateSchema.nullable().optional();

function validDateRange(input) {
  return (
    !input.startDate ||
    !input.dueDate ||
    input.dueDate >= input.startDate
  );
}

export const createProjectSchema = z
  .object({
    name: nameSchema,
    description: descriptionSchema.optional(),
    startDate: optionalDateSchema,
    dueDate: optionalDateSchema,
  })
  .strict()
  .refine(validDateRange, {
    path: ["dueDate"],
    message: "dueDate must not precede startDate.",
  });

export const updateProjectSchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    status: projectStatusSchema.optional(),
    startDate: optionalDateSchema,
    dueDate: optionalDateSchema,
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one project field must be provided.",
  })
  .refine(validDateRange, {
    path: ["dueDate"],
    message: "dueDate must not precede startDate.",
  });

export const listProjectsSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(100).optional(),
    status: projectStatusSchema.optional(),
    owner: objectIdSchema.optional(),
    sortBy: z
      .enum(["createdAt", "updatedAt", "name", "dueDate"])
      .default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const addProjectMemberSchema = z
  .object({
    userId: objectIdSchema,
    role: projectMemberRoleSchema.default(PROJECT_MEMBER_ROLES.MEMBER),
  })
  .strict();

export const updateProjectMemberRoleSchema = z
  .object({ role: projectMemberRoleSchema })
  .strict();

export const projectIdSchema = objectIdSchema;
export const projectMemberIdSchema = objectIdSchema;
