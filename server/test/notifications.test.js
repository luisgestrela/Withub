import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { silentLog } from "./helpers/env.js";
import { createFakeDb } from "./helpers/fake-db.js";

const { mergePreferences, isEnabled } = await import("../src/modules/notifications/preferences.js");
const { deliverEvent, sendWeeklyDigest, EMAIL_RATE_WINDOW_MS } = await import("../src/modules/notifications/service.js");
const { renderEmail } = await import("../src/modules/notifications/emails/templates.js");
const { planRecipients } = await import("../src/modules/notifications/recipients.js");

const STUDENT = randomUUID(), MENTOR = randomUUID(), MENTOR2 = randomUUID();
const PROJECT = "p-rover";
const MEETING = randomUUID();

function world(extra = {}) {
  return createFakeDb({
    projects: [{ id: PROJECT, title: "Rover autônomo", owner_id: STUDENT }],
    profiles: [{ id: STUDENT, full_name: "Bia Estudante" }, { id: MENTOR, full_name: "Carlos Mentor" }, { id: MENTOR2, full_name: "Dani Mentora" }],
    mentorships: [{ project_id: PROJECT, mentor_id: MENTOR, status: "active" }, { project_id: PROJECT, mentor_id: MENTOR2, status: "accepted" }],
    project_meetings: [{ id: MEETING, project_id: PROJECT, organizer_id: MENTOR, starts_at: "2026-12-10T15:00:00Z", note: "", status: "scheduled", join_url: `https://meet.jit.si/withub-${MEETING}` }],
    notification_preferences: [],
    notification_deliveries: [],
    push_subscriptions: [],
    ...extra,
  }, {
    unique: { notification_deliveries: [["event_id", "user_id", "channel"]] },
    users: { [STUDENT]: "bia@withub.test", [MENTOR]: "carlos@withub.test", [MENTOR2]: "dani@withub.test" },
    rpc: { notify_user: () => null },
  });
}

function fakeEmail({ fail = 0 } = {}) {
  const sent = [];
  let failures = fail;
  return { enabled: true, sent, async send(msg) { if (failures > 0) { failures -= 1; throw new Error("Resend fora"); } sent.push(msg); return { id: "e" }; } };
}
const noPush = { enabled: false, send: async () => ({ sent: 0, expired: [] }) };

const event = (type, payload, overrides = {}) => ({
  id: randomUUID(), type, version: 1, occurredAt: new Date().toISOString(), actorId: MENTOR, projectId: PROJECT, payload, ...overrides,
});
const accepted = () => event("mentorship.accepted", { mentorshipId: randomUUID(), mentorId: MENTOR, initiator: "student" });

test("preferências padrão: no site sempre, e-mail ligado, push desligado", () => {
  const prefs = mergePreferences([]);
  assert.deepEqual(prefs.mentorship, { in_app: true, email: true, push: false });
  const changed = mergePreferences([{ kind: "feedback", channel: "email", enabled: false }, { kind: "feedback", channel: "in_app", enabled: false }]);
  assert.equal(isEnabled(changed, "feedback", "email"), false);
  assert.equal(isEnabled(changed, "feedback", "in_app"), true);
});

test("mentoria aceita vai para o estudante que pediu", async () => {
  const plan = await planRecipients(world(), accepted());
  assert.equal(plan.length, 1);
  assert.equal(plan[0].userId, STUDENT);
  assert.equal(plan[0].template, "mentorship_accepted");
});

test("aceitar mentoria envia e-mail ao estudante", async () => {
  const db = world();
  const email = fakeEmail();
  await deliverEvent(accepted(), { db, email, push: noPush, log: silentLog });
  assert.equal(email.sent.length, 1);
  assert.equal(email.sent[0].to, "bia@withub.test");
  assert.match(email.sent[0].subject, /Mentoria aceita: Rover autônomo/);
  assert.match(email.sent[0].html, /Carlos Mentor/);
});

test("estudante que desligou o e-mail de mentoria não recebe", async () => {
  const db = world({ notification_preferences: [{ user_id: STUDENT, kind: "mentorship", channel: "email", enabled: false }] });
  const email = fakeEmail();
  const [result] = await deliverEvent(accepted(), { db, email, push: noPush, log: silentLog });
  assert.equal(result.email, "off");
  assert.equal(email.sent.length, 0);
});

test("o mesmo evento entregue duas vezes manda um e-mail só", async () => {
  const db = world();
  const email = fakeEmail();
  const e = accepted();
  await deliverEvent(e, { db, email, push: noPush, log: silentLog });
  const [again] = await deliverEvent(e, { db, email, push: noPush, log: silentLog });
  assert.equal(again.email, "duplicate");
  assert.equal(email.sent.length, 1);
});

test("falha no envio libera o registro e a nova tentativa envia", async () => {
  const db = world();
  const email = fakeEmail({ fail: 1 });
  const e = accepted();
  await assert.rejects(deliverEvent(e, { db, email, push: noPush, log: silentLog }), /Resend fora/);
  await deliverEvent(e, { db, email, push: noPush, log: silentLog });
  assert.equal(email.sent.length, 1);
});

test("segundo e-mail do mesmo tipo na mesma hora vai para o resumo semanal", async () => {
  const db = world();
  const email = fakeEmail();
  const feedback = () => event("feedback.sent", { historyId: randomUUID(), mentorId: MENTOR });
  const now = Date.now();
  await deliverEvent(feedback(), { db, email, push: noPush, log: silentLog, now });
  const [second] = await deliverEvent(feedback(), { db, email, push: noPush, log: silentLog, now: now + 60_000 });
  assert.equal(second.email, "digest");
  assert.equal(email.sent.length, 1);
  assert.ok(EMAIL_RATE_WINDOW_MS === 3_600_000);

  const digest = await sendWeeklyDigest(event("digest.weekly", {}, { projectId: null }), { db, email, log: silentLog });
  assert.deepEqual(digest, { users: 1, sent: 1 });
  assert.match(email.sent[1].subject, /resumo da semana/i);
  assert.match(email.sent[1].html, /Carlos Mentor enviou um feedback/);
  // O mesmo resumo não sai de novo.
  const again = await sendWeeklyDigest(event("digest.weekly", {}, { projectId: null }), { db, email, log: silentLog });
  assert.equal(again.users, 0);
});

test("reunião agendada: convite .ics anexo e quem agendou não recebe", async () => {
  const db = world();
  const email = fakeEmail();
  await deliverEvent(event("meeting.scheduled", { meetingId: MEETING, organizerId: MENTOR, startsAt: "2026-12-10T15:00:00Z" }), { db, email, push: noPush, log: silentLog });
  const to = email.sent.map((m) => m.to).sort();
  assert.deepEqual(to, ["bia@withub.test", "dani@withub.test"]);
  const ics = email.sent[0].attachments[0];
  assert.equal(ics.filename, "convite-mentoria.ics");
  assert.match(ics.content, /BEGIN:VCALENDAR/);
});

test("lembrete de reunião também entra na lista do site, sem duplicar", async () => {
  const db = world();
  const calls = [];
  db.rpc = async (name, args) => { calls.push({ name, args }); return { data: null, error: null }; };
  await deliverEvent(event("meeting.reminder", { meetingId: MEETING, window: "1h", startsAt: "2026-12-10T15:00:00Z" }), { db, email: fakeEmail(), push: noPush, log: silentLog });
  const keys = calls.filter((c) => c.name === "notify_user").map((c) => c.args.p_dedupe_key);
  assert.equal(keys.length, 3); // estudante + 2 mentores
  assert.ok(keys.every((k) => k === `rem:${MEETING}:1h`));
});

test("push ligado envia e remove inscrição expirada", async () => {
  const db = world({
    notification_preferences: [{ user_id: STUDENT, kind: "mentorship", channel: "push", enabled: true }],
    push_subscriptions: [{ user_id: STUDENT, endpoint: "https://push.test/ok", p256dh: "k", auth: "a" }, { user_id: STUDENT, endpoint: "https://push.test/old", p256dh: "k", auth: "a" }],
  });
  const pushed = [];
  const push = { enabled: true, send: async (subs, payload) => { pushed.push({ subs, payload }); return { sent: 1, expired: ["https://push.test/old"] }; } };
  const [result] = await deliverEvent(accepted(), { db, email: fakeEmail(), push, log: silentLog });
  assert.equal(result.push, "sent");
  assert.match(pushed[0].payload.body, /aceitou a mentoria/);
  assert.deepEqual(db.tables.push_subscriptions.map((s) => s.endpoint), ["https://push.test/ok"]);
});

test("templates renderizam em português com o título do projeto", async () => {
  for (const [name, data] of [
    ["mentorship_requested", { projectTitle: "Rover", fromName: "Bia", toMentor: true }],
    ["mentorship_accepted", { projectTitle: "Rover", fromName: "Carlos" }],
    ["feedback_received", { projectTitle: "Rover", fromName: "Carlos" }],
    ["project_evaluated", { projectTitle: "Rover", fromName: "Carlos", approved: true }],
    ["meeting_scheduled", { projectTitle: "Rover", fromName: "Carlos", startsAt: "2026-12-10T15:00:00Z", joinUrl: "https://meet.jit.si/withub-x" }],
    ["weekly_digest", { items: ["Item um", "Item dois"] }],
  ]) {
    const { subject, html, text } = await renderEmail(name, { ...data, url: "https://withub.test/x", settingsUrl: "https://withub.test/notificacoes/preferencias" });
    assert.ok(subject.length > 5, name);
    assert.match(html, /lang="pt-BR"/, name);
    assert.ok(text.includes("WitHub"), name);
  }
});
