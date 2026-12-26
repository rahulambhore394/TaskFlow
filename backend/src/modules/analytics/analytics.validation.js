import { z } from "zod";
import { ACTIVITY_ACTIONS } from "../activities/activity.constants.js";
import { TASK_PRIORITIES, TASK_STATUSES } from "../tasks/task.constants.js";
import {
  ANALYTICS_DEFAULT_LIMIT,
  ANALYTICS_MAX_LIMIT,
  DEADLINE_BUCKETS,
  MY_TASK_SECTIONS,
  PROJECT_ANALYTICS_SORT_FIELDS,
} from "./analytics.constants.js";

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid identifier.");

const taskStatusSchema = z.enum(Object.values(TASK_STATUSES));
const taskPrioritySchema = z.enum(Object.values(TASK_PRIORITIES));
const activityActionSchema = z.enum(Object.values(ACTIVITY_ACTIONS));

const startDateSchema = z.union([
  z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`)),
  z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
]);

const endDateSchema = z.union([
  z.iso.date().transform((value) => new Date(`${value}T23:59:59.999Z`)),
  z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
]);

const paginationFields = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ANALYTICS_MAX_LIMIT)
    .default(ANALYTICS_DEFAULT_LIMIT),
};

export const emptyQuerySchema = z.object({}).strict();

export const taskAnalyticsQuerySchema = z
  .object({
    projectId: objectIdSchema.optional(),
    assigneeId: objectIdSchema.optional(),
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    dateFrom: startDateSchema.optional(),
    dateTo: endDateSchema.optional(),
  })
  .strict()
  .refine(
    (input) =>
      input.dateFrom === undefined ||
      input.dateTo === undefined ||
      input.dateFrom <= input.dateTo,
    {
      path: ["dateTo"],
      message: "dateTo must not precede dateFrom.",
    },
  );

export const projectAnalyticsQuerySchema = z
  .object({
    ...paginationFields,
    sortBy: z.enum(PROJECT_ANALYTICS_SORT_FIELDS).default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const myTasksQuerySchema = z
  .object({
    section: z.enum(Object.values(MY_TASK_SECTIONS)).default(MY_TASK_SECTIONS.ALL),
    ...paginationFields,
  })
  .strict();

export const recentActivityQuerySchema = z
  .object({
    projectId: objectIdSchema.optional(),
    action: activityActionSchema.optional(),
    ...paginationFields,
  })
  .strict();

export const upcomingDeadlinesQuerySchema = z
  .object({
    projectId: objectIdSchema.optional(),
    assigneeId: objectIdSchema.optional(),
    bucket: z.enum(Object.values(DEADLINE_BUCKETS)).default(DEADLINE_BUCKETS.ALL),
    ...paginationFields,
  })
  .strict();
