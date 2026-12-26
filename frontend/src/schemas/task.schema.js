import { z } from "zod";
import {
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_PRIORITIES,
  TASK_TITLE_MAX_LENGTH,
} from "../constants/domain.js";

const titleField = z
  .string()
  .trim()
  .min(1, "Task title is required.")
  .max(
    TASK_TITLE_MAX_LENGTH,
    `Task title must be ${TASK_TITLE_MAX_LENGTH} characters or fewer.`,
  );

const descriptionField = z
  .string()
  .trim()
  .max(
    TASK_DESCRIPTION_MAX_LENGTH,
    `Description must be ${TASK_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
  );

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

export const taskFormSchema = z
  .object({
    title: titleField,
    description: descriptionField.optional(),
    priority: z.enum(Object.values(TASK_PRIORITIES)),
    assignedTo: z
      .string()
      .refine(
        (value) => value === "" || /^[a-f\d]{24}$/i.test(value),
        "Select a valid project member.",
      )
      .optional(),
    startDate: optionalDateString.optional(),
    dueDate: optionalDateString.optional(),
  })
  .refine(validDateRange, {
    path: ["dueDate"],
    message: "Due date must not precede start date.",
  });
