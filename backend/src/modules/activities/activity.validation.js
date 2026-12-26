import { z } from "zod";
import { WORKSPACE_ROLES } from "../workspaces/workspace.constants.js";
import { PROJECT_MEMBER_ROLES } from "../projects/project.constants.js";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ACTION_ENTITY_TYPES,
  ACTIVITY_CHANGED_FIELDS,
  ACTIVITY_ENTITY_TYPES,
  ACTIVITY_METADATA_BY_ACTION,
  ACTIVITY_METADATA_FIELDS,
} from "./activity.constants.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier.");
const activityActionSchema = z.enum(Object.values(ACTIVITY_ACTIONS));
const entityTypeSchema = z.enum(Object.values(ACTIVITY_ENTITY_TYPES));
const roleValues = [
  ...Object.values(WORKSPACE_ROLES),
  ...Object.values(PROJECT_MEMBER_ROLES),
];
const roleSchema = z.enum(roleValues);
const dateSchema = z.date();
const nullableDateSchema = dateSchema.nullable();

const metadataSchema = z
  .object({
    changedFields: z.array(z.enum(ACTIVITY_CHANGED_FIELDS)).max(6).optional(),
    oldStatus: z.enum(ACTIVITY_METADATA_FIELDS.oldStatus).optional(),
    newStatus: z.enum(ACTIVITY_METADATA_FIELDS.newStatus).optional(),
    oldPriority: z.enum(ACTIVITY_METADATA_FIELDS.oldPriority).optional(),
    newPriority: z.enum(ACTIVITY_METADATA_FIELDS.newPriority).optional(),
    oldRole: roleSchema.optional(),
    newRole: roleSchema.optional(),
    role: roleSchema.optional(),
    oldAssigneeId: objectIdSchema.nullable().optional(),
    newAssigneeId: objectIdSchema.nullable().optional(),
    oldDueDate: nullableDateSchema.optional(),
    newDueDate: nullableDateSchema.optional(),
  })
  .strict();

export const recordActivitySchema = z
  .object({
    workspaceId: objectIdSchema,
    actorId: objectIdSchema.nullable().optional(),
    action: activityActionSchema,
    entityType: entityTypeSchema,
    entityId: objectIdSchema,
    projectId: objectIdSchema.nullable().optional(),
    taskId: objectIdSchema.nullable().optional(),
    metadata: metadataSchema.default({}),
  })
  .strict()
  .superRefine((event, context) => {
    if (ACTIVITY_ACTION_ENTITY_TYPES[event.action] !== event.entityType) {
      context.addIssue({
        code: "custom",
        path: ["entityType"],
        message: "Activity action and entity type do not match.",
      });
    }
    if (event.taskId && !event.projectId) {
      context.addIssue({
        code: "custom",
        path: ["projectId"],
        message: "Project ID is required for task activity.",
      });
    }
    if (
      [
        ACTIVITY_ENTITY_TYPES.PROJECT,
        ACTIVITY_ENTITY_TYPES.TASK,
        ACTIVITY_ENTITY_TYPES.COMMENT,
      ].includes(event.entityType) &&
      !event.projectId
    ) {
      context.addIssue({
        code: "custom",
        path: ["projectId"],
        message: "Project ID is required for this activity.",
      });
    }
    if (
      [ACTIVITY_ENTITY_TYPES.TASK, ACTIVITY_ENTITY_TYPES.COMMENT].includes(
        event.entityType,
      ) &&
      !event.taskId
    ) {
      context.addIssue({
        code: "custom",
        path: ["taskId"],
        message: "Task ID is required for this activity.",
      });
    }
    const allowedMetadata = ACTIVITY_METADATA_BY_ACTION[event.action] ?? [];
    for (const key of Object.keys(event.metadata)) {
      if (!allowedMetadata.includes(key)) {
        context.addIssue({
          code: "custom",
          path: ["metadata", key],
          message: "Metadata field is not allowed for this activity.",
        });
      }
    }
    if (
      event.action === ACTIVITY_ACTIONS.TASK_STATUS_CHANGED &&
      (!event.metadata.oldStatus || !event.metadata.newStatus)
    ) {
      context.addIssue({
        code: "custom",
        path: ["metadata"],
        message: "Task status activity requires oldStatus and newStatus.",
      });
    }
    if (
      event.action === ACTIVITY_ACTIONS.TASK_UPDATED &&
      (!event.metadata.changedFields ||
        event.metadata.changedFields.length === 0)
    ) {
      context.addIssue({
        code: "custom",
        path: ["metadata", "changedFields"],
        message: "Task update activity requires changedFields.",
      });
    }
    if (
      [
        ACTIVITY_ACTIONS.TASK_ASSIGNED,
        ACTIVITY_ACTIONS.TASK_REASSIGNED,
      ].includes(event.action) &&
      (!Object.hasOwn(event.metadata, "oldAssigneeId") ||
        !Object.hasOwn(event.metadata, "newAssigneeId"))
    ) {
      context.addIssue({
        code: "custom",
        path: ["metadata"],
        message: "Assignment activity requires old and new assignee IDs.",
      });
    }
    if (
      event.action === ACTIVITY_ACTIONS.MEMBER_ROLE_CHANGED ||
      event.action === ACTIVITY_ACTIONS.PROJECT_MEMBER_ROLE_CHANGED
    ) {
      if (!event.metadata.oldRole || !event.metadata.newRole) {
        context.addIssue({
          code: "custom",
          path: ["metadata"],
          message: "Role change activity requires oldRole and newRole.",
        });
      }
    }
  });

const isoDateSchema = z.union([
  z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`)),
  z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
]);
const dateToSchema = z.union([
  z
    .iso.date()
    .transform((value) => new Date(`${value}T23:59:59.999Z`)),
  z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
]);

export const listActivitiesSchema = z
  .object({
    action: activityActionSchema.optional(),
    entityType: entityTypeSchema.optional(),
    actor: objectIdSchema.optional(),
    from: isoDateSchema.optional(),
    to: dateToSchema.optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()
  .refine(
    (input) =>
      input.from === undefined || input.to === undefined || input.from <= input.to,
    {
      path: ["to"],
      message: "to must not precede from.",
    },
  );
