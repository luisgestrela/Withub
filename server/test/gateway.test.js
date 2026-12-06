import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import request from "supertest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { createFakeDb, makeProjects } from "./helpers/fake-db.js";

const SUPA = "http://127.0.0.1:9";
let jwksServer, app, privateKey;

before(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256", use: "sig" };
  jwksServer = http.createServer((_req, res) => res.end(JSON.stringify({ keys: [jwk] })));
  await new Promise((r) => jwksServer.listen(0, r));
  Object.assign(process.env, {
    NODE_ENV: "test", SUPABASE_URL: SUPA, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "sec",
    SUPABASE_JWKS_URL: `http://127.0.0.1:${jwksServer.address().port}`,
    ALLOWED_ORIGINS: "https://withub.onrender.com", RATE_LIMIT_USER_PER_MIN: "5",
  });
  const [{ createApp }, { feedRouter }, { createCache, createMemoryStore }] = await Promise.all([
    import("../src/app.js"), import("../src/modules/feed/routes.js"), import("../src/core/cache.js"),
  ]);
  const db = createFakeDb({ project_feed: makeProjects(25), profiles: [] });
  const store = createCache(createMemoryStore());
  const queue = { health: async () => [{ queue_name: "withub_events", queue_length: 0 }] };
  app = createApp({ db, queue, store, modules: { feed: feedRouter({ db, userDbFor: () => db, store }) } });
});
after(() => jwksServer.close());

const token = (sub = "user-1") => new SignJWT({ email: "a@b.c" })
  .setProtectedHeader({ alg: "ES256", kid: "k1" }).setSubject(sub)
  .setIssuer(`${SUPA}/auth/v1`).setAudience("authenticated").setExpirationTime("5m").sign(privateKey);

test("toda resposta leva um x-request-id", async () => {
  const res = await request(app).get("/health/live");
  assert.match(res.headers["x-request-id"], /^[0-9a-f-]{36}$/);
});

test("x-request-id válido do cliente é mantido", async () => {
  const res = await request(app).get("/health/live").set("x-request-id", "req-abc-12345");
  assert.equal(res.headers["x-request-id"], "req-abc-12345");
  const bad = await request(app).get("/health/live").set("x-request-id", "<script>");
  assert.notEqual(bad.headers["x-request-id"], "<script>");
});

test("/health responde 200 quando banco e fila estão ok", async () => {
  const res = await request(app).get("/health");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.checks, { database: true, queue: true, cache: true });
});

test("CORS libera POST, PATCH e DELETE só para origens permitidas", async () => {
  const ok = await request(app).options("/api/v1/feed").set("Origin", "https://withub.onrender.com").set("Access-Control-Request-Method", "PATCH");
  assert.match(ok.headers["access-control-allow-methods"], /PATCH/);
  assert.match(ok.headers["access-control-allow-methods"], /DELETE/);
  assert.equal(ok.headers["access-control-allow-origin"], "https://withub.onrender.com");
  const no = await request(app).options("/api/v1/feed").set("Origin", "https://malicioso.com").set("Access-Control-Request-Method", "PATCH");
  assert.equal(no.headers["access-control-allow-origin"], undefined);
});

test("GET /api/v1/feed devolve 20 itens e o próximo cursor", async () => {
  const res = await request(app).get("/api/v1/feed").set("Authorization", `Bearer ${await token("feed-user")}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.items.length, 20);
  assert.ok(res.body.nextCursor);
  const next = await request(app).get(`/api/v1/feed?cursor=${res.body.nextCursor}`).set("Authorization", `Bearer ${await token("feed-user")}`);
  assert.equal(next.body.items.length, 5);
  assert.equal(next.body.nextCursor, null);
});

test("parâmetro inválido devolve 400 com { error } em português", async () => {
  const res = await request(app).get("/api/v1/feed?limit=500").set("Authorization", `Bearer ${await token("val-user")}`);
  assert.equal(res.status, 400);
  assert.equal(res.body.error, "Parâmetro inválido: limit.");
});

test("rota desconhecida devolve 404 em português", async () => {
  const res = await request(app).get("/nao-existe");
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "Rota não encontrada.");
});

test("limite por usuário: a 6ª requisição no minuto é recusada", async () => {
  const auth = `Bearer ${await token("limit-user")}`;
  for (let i = 0; i < 5; i += 1) assert.equal((await request(app).get("/api/v1/feed").set("Authorization", auth)).status, 200);
  const blocked = await request(app).get("/api/v1/feed").set("Authorization", auth);
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /Muitas requisições/);
  // Outro usuário não é afetado.
  assert.equal((await request(app).get("/api/v1/feed").set("Authorization", `Bearer ${await token("other-user")}`)).status, 200);
});
