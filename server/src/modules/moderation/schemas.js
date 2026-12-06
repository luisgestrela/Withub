import { z } from "zod";

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;
export const REPORT_CATEGORIES = ["ofensivo", "assedio", "spam", "dados_pessoais", "outro"];

export function encodeCursor(row) {
  return Buffer.from(JSON.stringify([row.created_at, row.id])).toString("base64url");
}

export function decodeCursor(value) {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [at, id] = parsed;
    if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
    if (!z.uuid().safeParse(id).success) return null;
    return { at, id };
  } catch {
    return null;
  }
}

export const reportBody = z.object({
  entityType: z.enum(["comment", "project"]),
  entityId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  category: z.enum(REPORT_CATEGORIES),
  reason: z.string().trim().max(500).default(""),
});

export const queueQuery = z.object({
  status: z.enum(["open", "approved", "hidden", "all"]).default("open"),
  cursor: z.string().max(512).optional().transform((value, ctx) => {
    if (!value) return null;
    const decoded = decodeCursor(value);
    if (!decoded) { ctx.addIssue({ code: "custom", message: "Cursor inválido." }); return z.NEVER; }
    return decoded;
  }),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
});

export const itemParams = z.object({ id: z.uuid() });
export const decisionBody = z.object({ decision: z.enum(["approve", "hide"]) });
