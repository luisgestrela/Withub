import { test } from "node:test";
import assert from "node:assert/strict";
import "./helpers/env.js";

const { buildMeetingIcs, jitsiUrl } = await import("../src/modules/meetings/ics.js");
const { meetingIcs } = await import("../src/modules/meetings/service.js");

const meetingId = "7b2f0c1e-1111-4a2b-9c3d-123456789abc";

test("link da sala Jitsi usa o id da reunião", () => {
  assert.equal(jitsiUrl(meetingId), `https://meet.jit.si/withub-${meetingId}`);
});

test(".ics válido com horário em UTC, sala e duração de 1 hora", () => {
  const ics = buildMeetingIcs({ id: meetingId, startsAt: "2026-12-10T15:00:00.000Z", projectTitle: "Rover autônomo", note: "Revisar o chassi" });
  assert.match(ics, /^BEGIN:VCALENDAR/);
  assert.match(ics, /BEGIN:VEVENT/);
  assert.match(ics, new RegExp(`UID:${meetingId}@withub`));
  assert.match(ics, /DTSTART:20261210T150000Z/);
  assert.match(ics, /DURATION:PT(1H|60M)|DTEND:20261210T160000Z/);
  assert.match(ics, /SUMMARY:Mentoria WitHub: Rover autônomo/);
  assert.match(ics.replace(/\r\n /g, ""), new RegExp(`meet\\.jit\\.si/withub-${meetingId}`));
});

test("data inválida é recusada", () => {
  assert.throws(() => buildMeetingIcs({ id: meetingId, startsAt: "amanhã", projectTitle: "X" }), /inválida/);
});

test("convite usa o join_url salvo e o link do projeto", () => {
  const ics = meetingIcs({ id: meetingId, starts_at: "2026-12-10T15:00:00Z", projectTitle: "Rover", note: "", join_url: "https://meet.jit.si/withub-x", project_id: "p-1" }, "https://withub.test");
  const flat = ics.replace(/\r\n /g, "");
  assert.match(flat, /LOCATION:https:\/\/meet\.jit\.si\/withub-x/);
  assert.match(flat, /withub\.test\/publicacao\/p-1/);
});
