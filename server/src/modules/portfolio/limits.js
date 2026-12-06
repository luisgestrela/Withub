import { HttpError, unwrap } from "../../core/errors.js";
import { config } from "../../core/config.js";

// Início do dia (UTC) para contar o uso diário.
export const startOfDay = (now = Date.now()) => { const d = new Date(now); d.setUTCHours(0, 0, 0, 0); return d.toISOString(); };

// Máximo de gerações completas e de regenerações de seção por usuário por dia.
export async function assertDailyLimit(db, userId, kind, { now = Date.now(), limits = config } = {}) {
  const max = kind === "generate" ? limits.aiDailyLimit : limits.aiSectionDailyLimit;
  const rows = unwrap(await db.from("portfolio_ai_usage").select("id").eq("user_id", userId).eq("kind", kind).gte("created_at", startOfDay(now)).limit(max + 1));
  if (rows.length >= max) {
    throw new HttpError(429, kind === "generate"
      ? `Você já gerou ${max} portfólios hoje. Tente de novo amanhã.`
      : `Você já regenerou ${max} seções hoje. Tente de novo amanhã.`);
  }
}
