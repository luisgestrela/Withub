import { z } from "zod";

export const MAX_SUGGESTIONS = 10;

export const suggestionParams = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });
export const suggestionQuery = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_SUGGESTIONS).default(5),
});
