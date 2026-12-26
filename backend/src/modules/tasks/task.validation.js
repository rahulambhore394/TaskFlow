import { z } from "zod";
import {
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_LIST_MAX_LIMIT,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TITLE_MAX_LENGTH,
} from "./task.constants.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier.");
const taskStatusSchema = z.enum(Object.values(TASK_STATUSES));
const taskPrioritySchema = z.enum(Object.values(TASK_PRIORITIES));
const titleSchema = z.string().trim().min(1).max(TASK_TITLE_MAX_LENGTH);
const descriptionSchema = z.string().trim().max(TASK_DESCRIPTION_MAX_LENGTH);
const isoDateSchema = z.union([
  z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`)),
  z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
]);
const inclusiveEndDateSchema = z.union([
  z
    .iso.date()
    .transform((value) => new Date(`${value}T23:59:59.999Z`)),
  z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
]);
const optionalDateSchema = isoDateSchema.nullable().optional();

function validDateRange(input) {
  return (
    input.startDate == null ||
    input.dueDate == null ||
    input.dueDate >= input.startDate
  );
}

export const createTaskSchema = z
  .object({
    title: titleSchema,
    description: descriptionSchema.optional(),
    startDate: optionalDateSchema,
    dueDate: optionalDateSchema,
  })
  .strict()
  .refine(validDateRange, {
    path: ["dueDate"],
    message: "dueDate must not precede startDate.",
  });

export const updateTaskSchema = z
  .object({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    priority: taskPrioritySchema.optional(),
    startDate: optionalDateSchema,
    dueDate: optionalDateSchema,
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one task field must be provided.",
  })
  .refine(validDateRange, {
    path: ["dueDate"],
    message: "dueDate must not precede startDate.",
  });

export const updateTaskStatusSchema = z
  .object({ status: taskStatusSchema })
  .strict();

export const updateTaskAssigneeSchema = z
  .object({ assignedTo: objectIdSchema.nullable() })
  .strict();

export const listTasksSchema = z
  .object({
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    assignedTo: objectIdSchema.optional(),
    createdBy: objectIdSchema.optional(),
    dueDateFrom: isoDateSchema.optional(),
    dueDateTo: inclusiveEndDateSchema.optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z
      .enum(["createdAt", "updatedAt", "dueDate", "priority", "status"])
      .default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    limit: z.coerce.number().int().min(1).max(TASK_LIST_MAX_LIMIT).default(20),
  })
  .strict()
  .refine(
    (input) =>
      input.dueDateFrom === undefined ||
      input.dueDateTo === undefined ||
      input.dueDateFrom <= input.dueDateTo,
    {
      path: ["dueDateTo"],
      message: "dueDateTo must not precede dueDateFrom.",
    },
  );

export const taskIdSchema = objectIdSchema;
