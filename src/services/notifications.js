import { supabase } from "./supabase.js";
import { backendRequest } from "./backend.js";

// Mesmos tipos e padrões do backend (server/src/modules/notifications/preferences.js).
export const NOTIFICATION_KINDS = [
  { kind: "mentorship", label: "Mentoria solicitada ou aceita" },
  { kind: "feedback", label: "Feedback recebido" },
  { kind: "evaluation", label: "Projeto avaliado" },
  { kind: "meeting", label: "Reuniões e lembretes" },
  { kind: "digest", label: "Resumo semanal" },
];
const DEFAULTS = { in_app: true, email: true, push: false };

const unwrap = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

function merge(rows) {
  return NOTIFICATION_KINDS.map(({ kind, label }) => {
    const pref = { kind, label, ...DEFAULTS };
    for (const row of rows) if (row.kind === kind && row.channel !== "in_app") pref[row.channel] = Boolean(row.enabled);
    return pref;
  });
}

// Preferências: pela API; sem ela, direto na tabela (a RLS só mostra as próprias linhas).
export async function loadNotificationPreferences() {
  const res = await backendRequest("/api/v1/notifications/preferences");
  if (res?.ok) return res.data;
  const rows = unwrap(await supabase.from("notification_preferences").select("kind,channel,enabled"));
  return { kinds: merge(rows), push: { available: Boolean(import.meta.env.VITE_VAPID_PUBLIC_KEY), publicKey: import.meta.env.VITE_VAPID_PUBLIC_KEY || null }, email: { available: true } };
}

export async function saveNotificationPreferences(preferences) {
  const res = await backendRequest("/api/v1/notifications/preferences", { method: "PUT", body: { preferences } });
  if (res?.ok) return res.data;
  if (res && !res.ok) throw new Error(res.data?.error || "Não foi possível salvar as preferências.");
  const { data: userResult } = await supabase.auth.getUser();
  const userId = userResult?.user?.id;
  if (!userId) throw new Error("Entre novamente para salvar as preferências.");
  unwrap(await supabase.from("notification_preferences").upsert(
    preferences.map((p) => ({ user_id: userId, kind: p.kind, channel: p.channel, enabled: p.enabled, updated_at: new Date().toISOString() })),
    { onConflict: "user_id,kind,channel" },
  ));
  return { kinds: merge(unwrap(await supabase.from("notification_preferences").select("kind,channel,enabled"))) };
}

export async function savePushSubscription(subscription) {
  const json = subscription.toJSON();
  const body = { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } };
  const res = await backendRequest("/api/v1/notifications/push-subscriptions", { method: "POST", body });
  if (res?.ok) return;
  if (res && !res.ok) throw new Error(res.data?.error || "Não foi possível ativar as notificações push.");
  const { data: userResult } = await supabase.auth.getUser();
  const { error } = await supabase.from("push_subscriptions").insert({ user_id: userResult.user.id, endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth });
  if (error && error.code !== "23505") throw new Error(error.message);
}

export async function deletePushSubscription(endpoint) {
  const res = await backendRequest("/api/v1/notifications/push-subscriptions", { method: "DELETE", body: { endpoint } });
  if (res?.ok) return;
  unwrap(await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint));
}
