import { z } from "zod";
import { unwrap } from "../../core/errors.js";

// Tipos configuráveis (iguais a public.notification_kinds() na migration 20261203000300).
export const KINDS = ["mentorship", "feedback", "evaluation", "meeting", "digest"];
export const CHANNELS = ["in_app", "email", "push"];

export const KIND_LABELS = {
  mentorship: "Mentoria solicitada ou aceita",
  feedback: "Feedback recebido",
  evaluation: "Projeto avaliado",
  meeting: "Reuniões e lembretes",
  digest: "Resumo semanal",
};

// Padrão: in-app sempre, e-mail ligado, push desligado até o usuário aceitar.
export const DEFAULTS = { in_app: true, email: true, push: false };

// Junta as linhas salvas com o padrão: { kind: { in_app, email, push } }.
export function mergePreferences(rows = []) {
  const prefs = Object.fromEntries(KINDS.map((kind) => [kind, { ...DEFAULTS }]));
  for (const row of rows) {
    if (prefs[row.kind] && row.channel in DEFAULTS) prefs[row.kind][row.channel] = row.channel === "in_app" ? true : Boolean(row.enabled);
  }
  return prefs;
}

export const isEnabled = (prefs, kind, channel) => (channel === "in_app" ? true : Boolean(prefs?.[kind]?.[channel]));

export async function loadPreferences(db, userId) {
  const rows = unwrap(await db.from("notification_preferences").select("kind,channel,enabled").eq("user_id", userId));
  return mergePreferences(rows);
}

export const updatePreferencesSchema = z.object({
  preferences: z.array(z.object({
    kind: z.enum(KINDS),
    channel: z.enum(["email", "push"]),
    enabled: z.boolean(),
  })).min(1).max(KINDS.length * 2),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z.url().max(1000).refine((url) => url.startsWith("https://"), "O endpoint precisa ser https."),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export const pushUnsubscribeSchema = z.object({ endpoint: z.url().max(1000) });
