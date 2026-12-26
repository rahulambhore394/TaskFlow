import { z } from "zod";

export const COMMENT_CONTENT_MAX_LENGTH = 5000;

export const commentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Comment content is required.")
    .max(
      COMMENT_CONTENT_MAX_LENGTH,
      `Comment must be ${COMMENT_CONTENT_MAX_LENGTH} characters or fewer.`,
    ),
});
