import { z } from "zod";
import { COMMENT_CONTENT_MAX_LENGTH } from "../../models/Comment.js";

export const commentIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid identifier.");

const contentSchema = z
  .string()
  .trim()
  .min(1, "Comment content is required.")
  .max(COMMENT_CONTENT_MAX_LENGTH, "Comment is too long.");

export const createCommentSchema = z
  .object({ content: contentSchema })
  .strict();

export const updateCommentSchema = z
  .object({ content: contentSchema })
  .strict();

export const listCommentsSchema = z
  .object({
    sortOrder: z.enum(["asc", "desc"]).default("asc"),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
