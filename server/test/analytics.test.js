import { test } from "node:test";
import assert from "node:assert/strict";
import { silentLog } from "./helpers/env.js";
import { createFakeDb } from "./helpers/fake-db.js";

const { getMentorIndicators } = await import("../src/modules/analytics/service.js");
const { analyticsHandlers } = await import("../src/modules/analytics/handlers.js");
const { analyticsDb, MENTOR, OTHER_MENTOR, AT } = await import("./helpers/analytics-world.js");

const STUDENT = "11111111-1111-4111-8111-111111111111";

const userDb = (id, role) => createFakeDb({
  profiles: [{ id, role }],
  project_history_feed: [
    { id: "h1", project_id: "p-1", author_id: id, kind: "decision", occurred_at: "2026-12-01T10:00:00Z", to_stage: "approved" },
    { id: "h2", project_id: "p-1", author_id: id, kind: "feedback", occurred_at: "2026-12-02T10:00:00Z", to_stage: null },
  ],
  project_feed: [{ id: "p-1", title: "Rover", author_name: "Bia" }],
});

test("mentor lê só a própria linha das views materializadas, com agregados da plataforma", async () => {
  const out = await getMentorIndicators({ db: analyticsDb(), userDb: userDb(MENTOR, "mentor"), user: { id: MENTOR }, decisionsLimit: 20 });
  assert.equal(out.source, "materialized");
  assert.equal(out.refreshedAt, AT);
  assert.equal(out.indicators.tracked, 4);
  assert.equal(out.indicators.approvalRate, 0.6);
  assert.equal(out.indicators.avgResponseMs, 7200000);
  assert.ok(!JSON.stringify(out).includes(OTHER_MENTOR), "nada de outro mentor");
  assert.deepEqual(out.platform, { totalProjects: 40, totalMentors: 8, activeMentorships: 12, avgActivePerMentor: 1.5, approvalRate: 0.75 });
  assert.deepEqual(out.projectsByStage.map((s) => s.stage), ["sem_etapa", "awaiting", "approved"]);
  assert.equal(out.stageDurations[0].avgSeconds, 60);
  assert.deepEqual(out.decisions, [{ id: "h1", projectId: "p-1", at: "2026-12-01T10:00:00Z", to: "approved", title: "Rover", student: "Bia" }]);
});

test("mentor ainda sem linha (view não atualizada) recebe zeros; estudante recebe 403", async () => {
  const out = await getMentorIndicators({ db: analyticsDb(), userDb: userDb("55555555-5555-4555-8555-555555555555", "mentor"), user: { id: "55555555-5555-4555-8555-555555555555" }, decisionsLimit: 0 });
  assert.equal(out.indicators.tracked, 0);
  assert.equal(out.indicators.avgResponseMs, null);
  assert.deepEqual(out.decisions, []);
  await assert.rejects(getMentorIndicators({ db: analyticsDb(), userDb: userDb(STUDENT, "student"), user: { id: STUDENT }, decisionsLimit: 20 }), { status: 403 });
});

test("job de hora em hora chama refresh_analytics (repetir é inofensivo)", async () => {
  let calls = 0;
  const db = createFakeDb({}, { rpc: { refresh_analytics: () => { calls += 1; return AT; } } });
  const handlers = analyticsHandlers({ db });
  assert.equal(await handlers["analytics.refresh"]({ payload: {} }, { log: silentLog }), "refreshed");
  assert.equal(await handlers["analytics.refresh"]({ payload: {} }, { log: silentLog }), "refreshed");
  assert.equal(calls, 2);
});
