import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import request from "supertest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { createFakeDb } from "./helpers/fake-db.js";

const SUPA = "http://127.0.0.1:9";
const ADMIN = "99999999-9999-4999-8999-999999999999";
const USER = "11111111-1111-4111-8111-111111111111";
const MENTOR = "33333333-3333-4333-8333-333333333333";
let jwksServer, app, privateKey;
const reports = [], decisions = [];

before(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256", use: "sig" };
  jwksServer = http.createServer((_req, res) => res.end(JSON.stringify({ keys: [jwk] })));
  await new Promise((r) => jwksServer.listen(0, r));
  Object.assign(process.env, {
    NODE_ENV: "test", SUPABASE_URL: SUPA, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "sec",
    SUPABASE_JWKS_URL: `http://127.0.0.1:${jwksServer.address().port}`, MATCHING_MAX_ACTIVE: "2",
  });
  const [{ createApp }, { moderationRouter }, { matchingRouter }, { analyticsRouter }, { analyticsDb }] = await Promise.all([
    import("../src/app.js"), import("../src/modules/moderation/routes.js"), import("../src/modules/matching/routes.js"),
    import("../src/modules/analytics/routes.js"), import("./helpers/analytics-world.js"),
  ]);
  // "Cliente do usuário": cada token vê só o que a RLS/RPC deixaria.
  const userDbFor = (token) => {
    const sub = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub;
    const db = createFakeDb({
      profiles: [{ id: sub, role: sub === MENTOR ? "mentor" : "student" }],
      projects: [{ id: "p-1", owner_id: USER, category: "engineering", seeking_mentor: true }],
    }, {
      rpc: {
        is_admin: () => sub === ADMIN,
        report_content: (args) => { reports.push({ sub, ...args }); return "q-1"; },
        list_moderation_queue: () => [{ id: "q-1", created_at: "2026-12-05T10:00:00Z", entity_type: "comment", content_body: "texto" }],
        review_moderation_item: (args) => { decisions.push(args); return null; },
      },
    });
    return db;
  };
  const db = createFakeDb({ embeddings: [] });
  app = createApp({
    db, queue: { health: async () => [{}] }, store: { ping: async () => true, store: { kind: "memory" } },
    modules: {
      moderation: moderationRouter({ userDbFor }),
      matching: matchingRouter({ db, userDbFor }),
      analytics: analyticsRouter({ db: analyticsDb(), userDbFor }),
    },
  });
});
after(() => jwksServer.close());

const auth = async (sub) => `Bearer ${await new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: "k1" }).setSubject(sub)
  .setIssuer(`${SUPA}/auth/v1`).setAudience("authenticated").setExpirationTime("5m").sign(privateKey)}`;

test("rotas novas exigem login", async () => {
  for (const path of ["/api/v1/moderation/me", "/api/v1/moderation/queue", "/api/v1/projects/p-1/mentor-suggestions", "/api/v1/analytics/mentor-indicators"]) {
    assert.equal((await request(app).get(path)).status, 401, path);
  }
  assert.equal((await request(app).post("/api/v1/moderation/reports").send({})).status, 401);
});

test("usuário comum não acessa a fila nem decide; administrador sim", async () => {
  const user = await auth(USER), adm = await auth(ADMIN);
  assert.deepEqual((await request(app).get("/api/v1/moderation/me").set("Authorization", user)).body, { isAdmin: false });
  const denied = await request(app).get("/api/v1/moderation/queue").set("Authorization", user);
  assert.equal(denied.status, 403);
  assert.deepEqual(denied.body, { error: "Área restrita a administradores." });
  assert.equal((await request(app).post("/api/v1/moderation/queue/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/decision").set("Authorization", user).send({ decision: "approve" })).status, 403);
  assert.equal(decisions.length, 0);

  assert.deepEqual((await request(app).get("/api/v1/moderation/me").set("Authorization", adm)).body, { isAdmin: true });
  const queue = await request(app).get("/api/v1/moderation/queue?status=open&limit=20").set("Authorization", adm);
  assert.equal(queue.status, 200);
  assert.equal(queue.body.items.length, 1);
  assert.equal(queue.body.nextCursor, null);
  assert.equal((await request(app).get("/api/v1/moderation/queue?limit=500").set("Authorization", adm)).status, 400);
  const ok = await request(app).post("/api/v1/moderation/queue/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/decision").set("Authorization", adm).send({ decision: "hide" });
  assert.equal(ok.status, 200);
  assert.deepEqual(decisions[0], { p_item_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", p_decision: "hide" });
  assert.equal((await request(app).post("/api/v1/moderation/queue/nao-e-uuid/decision").set("Authorization", adm).send({ decision: "hide" })).status, 400);
  assert.equal((await request(app).post("/api/v1/moderation/queue/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/decision").set("Authorization", adm).send({ decision: "delete" })).status, 400);
});

test("denúncia validada com Zod e registrada com o usuário do token", async () => {
  const user = await auth(USER);
  const res = await request(app).post("/api/v1/moderation/reports").set("Authorization", user)
    .send({ entityType: "comment", entityId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", category: "assedio", reason: "  ataque pessoal  " });
  assert.equal(res.status, 201);
  assert.equal(reports[0].sub, USER);
  assert.equal(reports[0].p_reason, "ataque pessoal");
  const bad = await request(app).post("/api/v1/moderation/reports").set("Authorization", user).send({ entityType: "message", entityId: "x", category: "spam" });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /Parâmetro inválido/);
});

test("sugestões: id validado, dono recebe 'processing' enquanto o vetor não existe, outro estudante 403", async () => {
  assert.equal((await request(app).get("/api/v1/projects/p%201/mentor-suggestions").set("Authorization", await auth(USER))).status, 400);
  assert.equal((await request(app).get("/api/v1/projects/p-1/mentor-suggestions?limit=50").set("Authorization", await auth(USER))).status, 400);
  const owner = await request(app).get("/api/v1/projects/p-1/mentor-suggestions").set("Authorization", await auth(USER));
  assert.equal(owner.status, 200);
  assert.deepEqual(owner.body, { status: "processing", items: [] });
  const other = await request(app).get("/api/v1/projects/p-1/mentor-suggestions").set("Authorization", await auth("22222222-2222-4222-8222-222222222222"));
  assert.equal(other.status, 403);
});

test("indicadores: mentor lê das views materializadas; estudante recebe 403", async () => {
  const res = await request(app).get("/api/v1/analytics/mentor-indicators").set("Authorization", await auth(MENTOR));
  assert.equal(res.status, 200);
  assert.equal(res.body.source, "materialized");
  assert.equal(res.body.indicators.tracked, 4);
  assert.equal((await request(app).get("/api/v1/analytics/mentor-indicators").set("Authorization", await auth(USER))).status, 403);
});
