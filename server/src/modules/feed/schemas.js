import { z } from "zod";

export const STEAM_CATEGORIES = ["science", "technology", "engineering", "arts", "mathematics"];
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

// Cursor opaco: base64url de [published_at, id] do último item da página.
export function encodeCursor(row) {
  return Buffer.from(JSON.stringify([row.published_at, row.id])).toString("base64url");
}

export function decodeCursor(cursor) {
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!Array.isArray(value) || value.length !== 2) return null;
    const [publishedAt, id] = value;
    if (typeof publishedAt !== "string" || Number.isNaN(Date.parse(publishedAt))) return null;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
    return { publishedAt, id };
  } catch {
    return null;
  }
}

export const feedQuerySchema = z.object({
  cursor: z.string().max(512).optional()
    .transform((value, ctx) => {
      if (!value) return null;
      const decoded = decodeCursor(value);
      if (!decoded) { ctx.addIssue({ code: "custom", message: "Cursor inválido." }); return z.NEVER; }
      return decoded;
    }),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
  category: z.enum(STEAM_CATEGORIES).optional(),
  fresh: z.enum(["0", "1"]).optional(),
});
