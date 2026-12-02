import { unwrap } from "../../core/errors.js";
import { config } from "../../core/config.js";
import { meetingIcs } from "../meetings/service.js";
import { isEnabled, loadPreferences } from "./preferences.js";
import { planRecipients } from "./recipients.js";
import { renderEmail } from "./emails/templates.js";

export const EMAIL_RATE_WINDOW_MS = 60 * 60 * 1000; // 1 e-mail por tipo por hora

const settingsUrl = (appUrl) => `${appUrl}/notificacoes/preferencias`;

async function emailOf(db, userId) {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error) throw new Error(error.message);
  return data?.user?.email || null;
}

// Já houve envio deste evento para este usuário neste canal? (idempotência por event.id)
async function alreadyDelivered(db, eventId, userId, channel) {
  const row = unwrap(await db.from("notification_deliveries").select("id")
    .eq("event_id", eventId).eq("user_id", userId).eq("channel", channel).maybeSingle());
  return Boolean(row);
}

// Registra o envio. Devolve false se outra entrega do mesmo evento chegou antes (23505).
async function claim(db, row) {
  const { error } = await db.from("notification_deliveries").insert(row);
  if (!error) return true;
  if (error.code === "23505") return false;
  throw new Error(error.message);
}

const release = (db, eventId, userId, channel) =>
  db.from("notification_deliveries").delete().eq("event_id", eventId).eq("user_id", userId).eq("channel", channel);

async function sentRecently(db, userId, kind, now) {
  const since = new Date(now - EMAIL_RATE_WINDOW_MS).toISOString();
  const rows = unwrap(await db.from("notification_deliveries").select("id")
    .eq("user_id", userId).eq("kind", kind).eq("channel", "email").eq("status", "sent").gte("created_at", since).limit(1));
  return rows.length > 0;
}

async function deliverEmail({ db, event, item, email, log, now, appUrl }) {
  if (await alreadyDelivered(db, event.id, item.userId, "email")) return "duplicate";
  const base = { event_id: event.id, user_id: item.userId, kind: item.kind, channel: "email", summary: item.summary.slice(0, 500) };
  // Limite: já houve e-mail deste tipo na última hora → vai para o resumo semanal.
  if (await sentRecently(db, item.userId, item.kind, now)) {
    await claim(db, { ...base, status: "digest" });
    return "digest";
  }
  const to = email.enabled ? await emailOf(db, item.userId) : null;
  if (!to) {
    await claim(db, { ...base, status: "skipped" });
    return "skipped";
  }
  if (!(await claim(db, { ...base, status: "sent" }))) return "duplicate";
  try {
    const message = await renderEmail(item.template, { ...item.data, url: appUrl + item.path, settingsUrl: settingsUrl(appUrl) });
    const attachments = item.template === "meeting_scheduled" && item.meeting
      ? [{ filename: "convite-mentoria.ics", content: meetingIcs(item.meeting, appUrl), contentType: "text/calendar" }]
      : [];
    await email.send({ to, ...message, attachments });
    return "sent";
  } catch (err) {
    // Libera o registro para a próxima tentativa do worker reenviar.
    await release(db, event.id, item.userId, "email");
    log.warn({ err: err.message, userId: item.userId }, "falha ao enviar e-mail");
    throw err;
  }
}

async function deliverPush({ db, event, item, push, appUrl }) {
  if (!push.enabled) return "skipped";
  if (await alreadyDelivered(db, event.id, item.userId, "push")) return "duplicate";
  const subs = unwrap(await db.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", item.userId).limit(20));
  if (!subs.length) return "skipped";
  if (!(await claim(db, { event_id: event.id, user_id: item.userId, kind: item.kind, channel: "push", status: "sent", summary: item.summary.slice(0, 500) }))) return "duplicate";
  try {
    const result = await push.send(subs, { title: "WitHub", body: item.summary, url: appUrl + item.path });
    if (result.expired.length) await db.from("push_subscriptions").delete().in("endpoint", result.expired);
    return "sent";
  } catch (err) {
    await release(db, event.id, item.userId, "push");
    throw err;
  }
}

// Trata um evento: para cada destinatário, respeita as preferências e envia por e-mail e push.
export async function deliverEvent(event, { db, email, push, log, now = Date.now(), appUrl = config.publicAppUrl }) {
  const plan = await planRecipients(db, event);
  const results = [];
  for (const item of plan) {
    const prefs = await loadPreferences(db, item.userId);
    if (item.inApp) {
      unwrap(await db.rpc("notify_user", {
        p_user_id: item.userId, p_dedupe_key: item.inApp.dedupeKey, p_kind: "meeting",
        p_body: item.inApp.body, p_target_path: item.path, p_project_id: event.projectId,
      }));
    }
    const result = { userId: item.userId, kind: item.kind, email: "off", push: "off" };
    if (isEnabled(prefs, item.kind, "email")) result.email = await deliverEmail({ db, event, item, email, log, now, appUrl });
    if (isEnabled(prefs, item.kind, "push")) result.push = await deliverPush({ db, event, item, push, appUrl });
    results.push(result);
  }
  log.info({ eventId: event.id, type: event.type, results }, "notificações processadas");
  return results;
}

// Resumo semanal: junta os avisos que ficaram de fora pelo limite de 1 e-mail por hora.
export async function sendWeeklyDigest(event, { db, email, log, appUrl = config.publicAppUrl }) {
  const pending = unwrap(await db.from("notification_deliveries").select("id,user_id,summary,created_at")
    .eq("status", "digest").is("digested_at", null).order("created_at").limit(5000));
  const byUser = new Map();
  for (const row of pending) (byUser.get(row.user_id) || byUser.set(row.user_id, []).get(row.user_id)).push(row);
  let sent = 0;
  for (const [userId, rows] of byUser) {
    const prefs = await loadPreferences(db, userId);
    const markDone = () => db.from("notification_deliveries").update({ digested_at: new Date().toISOString() }).in("id", rows.map((r) => r.id));
    if (!isEnabled(prefs, "digest", "email") || !email.enabled) { await markDone(); continue; }
    if (await alreadyDelivered(db, event.id, userId, "email")) { await markDone(); continue; }
    const to = await emailOf(db, userId);
    if (!to) { await markDone(); continue; }
    if (!(await claim(db, { event_id: event.id, user_id: userId, kind: "digest", channel: "email", status: "sent", summary: `${rows.length} itens no resumo` }))) continue;
    try {
      const message = await renderEmail("weekly_digest", { items: rows.map((r) => r.summary), url: appUrl, settingsUrl: settingsUrl(appUrl) });
      await email.send({ to, ...message });
      await markDone();
      sent += 1;
    } catch (err) {
      await release(db, event.id, userId, "email");
      throw err;
    }
  }
  log.info({ eventId: event.id, users: byUser.size, sent }, "resumo semanal processado");
  return { users: byUser.size, sent };
}
