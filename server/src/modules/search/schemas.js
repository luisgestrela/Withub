import { z } from "zod";
import { STEAM_CATEGORIES, DEFAULT_LIMIT, MAX_LIMIT } from "../feed/schemas.js";

// Cursor opaco da busca: base64url de "<pontuação>|<id>" do último item.
export const encodeSearchCursor = (score, id) => Buffer.from(`${score}|${id}`).toString("base64url");

export function decodeSearchCursor(cursor) {
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8");
    return /^[0-9]+(\.[0-9]+)?\|[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  type: z.enum(["project", "mentor"]).default("project"),
  category: z.enum(STEAM_CATEGORIES).optional(),
  cursor: z.string().max(300).optional()
    .transform((value, ctx) => {
      if (!value) return null;
      const decoded = decodeSearchCursor(value);
      if (!decoded) { ctx.addIssue({ code: "custom", message: "Cursor inválido." }); return z.NEVER; }
      return decoded;
    }),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
});
