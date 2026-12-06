import { z } from "zod";

export const DECISIONS_LIMIT = 20;
export const indicatorsQuery = z.object({
  decisions: z.coerce.number().int().min(0).max(100).default(DECISIONS_LIMIT),
});
