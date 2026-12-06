import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

process.env.SUPABASE_URL ||= "http://127.0.0.1:9";
process.env.SUPABASE_PUBLISHABLE_KEY ||= "pub";
process.env.SUPABASE_SECRET_KEY ||= "sec";
process.env.NODE_ENV = "test";

const { handleMessage, createWorker, backoffSeconds, MAX_ATTEMPTS } = await import("../src/worker.js");
const { parseEvent } = await import("../src/core/events.js");
const { logger } = await import("../src/core/logger.js");

const event = (overrides = {}) => ({
  id: randomUUID(), type: "project.published", version: 1, occurredAt: "2026-12-02T10:00:00.000Z",
  actorId: randomUUID(), projectId: "p-abc",
  payload: { ownerId: randomUUID(), category: "technology", publishedAt: "2026-12-02T10:00:00+00:00" },
  ...overrides,
});

// Fila falsa em memória com o mesmo contrato de core/queue.js.
function fakeQueue(messages = []) {
  const state = { messages: [...messages], archived: [], retries: [], dead: [], processed: new Set() };
  return {
    state,
    async read(qty) {
      const batch = state.messages.splice(0, qty);
      return batch.map((m) => ({ ...m, read_ct: (m.read_ct || 0) + 1 }));
    },
    async archive(id) { state.archived.push(id); },
    async retry(id, delay) { state.retries.push({ id, delay }); },
    async deadLetter(id, message, error) { state.dead.push({ id, message, error }); },
    async isProcessed(id) { return state.processed.has(id); },
    async markProcessed(id) { state.processed.add(id); },
  };
}

test("contrato aceita os 10 tipos e recusa payload errado", () => {
  assert.equal(parseEvent(event()).type, "project.published");
  assert.throws(() => parseEvent(event({ type: "project.deleted" })));
  assert.throws(() => parseEvent(event({ payload: { ownerId: "não-é-uuid" } })));
});

test("evento tratado é marcado como processado e arquivado", async () => {
  const queue = fakeQueue();
  const seen = [];
  const result = await handleMessage({ msg_id: 1, read_ct: 1, message: event() }, { queue, handlers: { "project.published": async (e) => seen.push(e.id) }, log: logger });
  assert.equal(result, "done");
  assert.equal(seen.length, 1);
  assert.deepEqual(queue.state.archived, [1]);
  assert.equal(queue.state.processed.size, 1);
});

test("project.published entregue duas vezes é consumido exatamente uma vez", async () => {
  const e = event();
  const queue = fakeQueue();
  let calls = 0;
  const handlers = { "project.published": async () => { calls += 1; } };
  await handleMessage({ msg_id: 1, read_ct: 1, message: e }, { queue, handlers, log: logger });
  const second = await handleMessage({ msg_id: 2, read_ct: 1, message: e }, { queue, handlers, log: logger });
  assert.equal(second, "duplicate");
  assert.equal(calls, 1);
  assert.deepEqual(queue.state.archived, [1, 2]);
});

test("falha agenda nova tentativa com backoff crescente", async () => {
  const queue = fakeQueue();
  const handlers = { "project.published": async () => { throw new Error("falhou"); } };
  for (const attempt of [1, 2, 3, 4]) {
    assert.equal(await handleMessage({ msg_id: attempt, read_ct: attempt, message: event() }, { queue, handlers, log: logger }), "retry");
  }
  assert.deepEqual(queue.state.retries.map((r) => r.delay), [10, 20, 40, 80]);
  assert.equal(queue.state.processed.size, 0);
  assert.equal(backoffSeconds(10), 300);
});

test("na 5ª falha o evento vai para a DLQ com o motivo", async () => {
  const queue = fakeQueue();
  const handlers = { "project.published": async () => { throw new Error("banco fora"); } };
  const result = await handleMessage({ msg_id: 9, read_ct: MAX_ATTEMPTS, message: event() }, { queue, handlers, log: logger });
  assert.equal(result, "dead");
  assert.equal(queue.state.dead.length, 1);
  assert.equal(queue.state.dead[0].error, "banco fora");
});

test("evento fora do contrato vai direto para a DLQ", async () => {
  const queue = fakeQueue();
  const result = await handleMessage({ msg_id: 3, read_ct: 1, message: { type: "x" } }, { queue, handlers: {}, log: logger });
  assert.equal(result, "invalid");
  assert.equal(queue.state.dead.length, 1);
});

test("worker lê em lote e despacha por tipo", async () => {
  const messages = [event(), event({ type: "comment.created", payload: { commentId: randomUUID(), authorId: randomUUID() } })]
    .map((message, i) => ({ msg_id: i + 1, message }));
  const queue = fakeQueue(messages);
  const types = [];
  const handlers = {
    "project.published": async (e) => types.push(e.type),
    "comment.created": async (e) => types.push(e.type),
  };
  const worker = createWorker({ queue, handlers, batchSize: 10, log: logger });
  assert.equal(await worker.tick(), 2);
  assert.deepEqual(types, ["project.published", "comment.created"]);
  assert.equal(queue.state.archived.length, 2);
});

test("Fase 3B: eventos novos no contrato e handler sabe quando é a última tentativa", async () => {
  const updated = event({ type: "project.updated", payload: { ownerId: randomUUID(), visibility: "public", fields: ["title", "tags"] } });
  assert.equal(parseEvent(updated).type, "project.updated");
  assert.throws(() => parseEvent(event({ type: "project.updated", payload: { ownerId: randomUUID(), visibility: "public", fields: [] } })));
  assert.equal(parseEvent(event({ type: "mentor.updated", projectId: null, payload: { mentorId: randomUUID() } })).type, "mentor.updated");
  assert.equal(parseEvent(event({ type: "analytics.refresh", projectId: null, payload: {} })).type, "analytics.refresh");

  const seen = [];
  const handlers = { "project.updated": async (_e, ctx) => { seen.push(ctx.lastAttempt); } };
  await handleMessage({ msg_id: 1, read_ct: 1, message: updated }, { queue: fakeQueue(), handlers, log: logger });
  await handleMessage({ msg_id: 2, read_ct: MAX_ATTEMPTS, message: { ...updated, id: randomUUID() } }, { queue: fakeQueue(), handlers, log: logger });
  assert.deepEqual(seen, [false, true]);
});
