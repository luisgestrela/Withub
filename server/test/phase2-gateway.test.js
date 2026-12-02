import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import request from "supertest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { createFakeDb } from "./helpers/fake-db.js";

const SUPA = "http://127.0.0.1:9";
const MEETING = "7b2f0c1e-1111-4a2b-9c3d-123456789abc";
let jwksServer, app, privateKey, db;

before(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256", use: "sig" };
  jwksServer = http.createServer((_req, res) => res.end(JSON.stringify({ keys: [jwk] })));
  await new Promise((r) => jwksServer.listen(0, r));
  Object.assign(process.env, {
    NODE_ENV: "test", SUPABASE_URL: SUPA, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "sec",
    SUPABASE_JWKS_URL: `http://127.0.0.1:${jwksServer.address().port}`, ALLOWED_ORIGINS: "https://withub.onrender.com",
  });
  const [{ createApp }, { searchRouter }, { notificationsRouter }, { meetingsRouter }, { legacyRouter }, { feedRouter }] = await Promise.all([
    import("../src/app.js"), import("../src/modules/search/routes.js"), import("../src/modules/notifications/routes.js"),
    import("../src/modules/meetings/routes.js"), import("../src/modules/legacy/routes.js"), import("../src/modules/feed/routes.js"),
  ]);
  db = createFakeDb({
    project_feed: [{ id: "p-1", title: "Robótica educacional" }],
    project_meetings: [{ id: MEETING, project_id: "p-1", organizer_id: "m", starts_at: "2026-12-10T15:00:00Z", note: "", status: "scheduled", join_url: `https://meet.jit.si/withub-${MEETING}` }],
    project_restricted_files: [
      { id: "f-clean", project_id: "p-1", storage_path: "p-1/ok.pdf", original_name: "ok.pdf", scan_status: "clean" },
      { id: "f-pending", project_id: "p-1", storage_path: "p-1/novo.zip", original_name: "novo.zip", scan_status: "pending" },
      { id: "f-eicar", project_id: "p-1", storage_path: "p-1/eicar.zip", original_name: "eicar.zip", scan_status: "infected" },
    ],
    notification_preferences: [],
    push_subscriptions: [],
  }, { unique: { push_subscriptions: [["endpoint"]] } });
  // O fake db.storage.createSignedUrl não existe: só a versão em lote. Adiciona a unitária.
  const storageFrom = db.storage.from;
  db.storage.from = (bucket) => ({ ...storageFrom(bucket), createSignedUrl: async (path) => ({ data: { signedUrl: `https://signed.test/${path}` }, error: null }) });
  const provider = { name: "fake", searchProjects: async () => [{ id: "p-1", score: 1.1 }], searchMentors: async () => [] };
  const userDbFor = () => db;
  app = createApp({
    db, queue: { health: async () => [{}] }, store: { ping: async () => true, store: { kind: "memory" } },
    modules: {
      feed: feedRouter({ db, userDbFor }),
      search: searchRouter({ provider, userDbFor }),
      notifications: notificationsRouter({ userDbFor }),
      meetings: meetingsRouter({ userDbFor }),
      legacy: legacyRouter({ userDbFor, db }),
    },
  });
});
after(() => jwksServer.close());

const auth = async (sub = "11111111-1111-4111-8111-111111111111") => `Bearer ${await new SignJWT({ email: "a@b.c" })
  .setProtectedHeader({ alg: "ES256", kid: "k1" }).setSubject(sub)
  .setIssuer(`${SUPA}/auth/v1`).setAudience("authenticated").setExpirationTime("5m").sign(privateKey)}`;

test("rotas novas exigem login", async () => {
  for (const path of ["/api/v1/search?q=robotica", "/api/v1/notifications/preferences", `/api/v1/meetings/${MEETING}/ics`])
    assert.equal((await request(app).get(path)).status, 401, path);
});

test("GET /api/v1/search devolve projetos encontrados", async () => {
  const res = await request(app).get("/api/v1/search?q=robotica").set("Authorization", await auth());
  assert.equal(res.status, 200);
  assert.equal(res.body.type, "project");
  assert.equal(res.body.items[0].title, "Robótica educacional");
});

test("busca com 1 letra devolve 400 em português", async () => {
  const res = await request(app).get("/api/v1/search?q=r").set("Authorization", await auth());
  assert.equal(res.status, 400);
  assert.equal(res.body.error, "Parâmetro inválido: q.");
});

test("preferências: padrão e gravação só de e-mail e push", async () => {
  const token = await auth();
  const get = await request(app).get("/api/v1/notifications/preferences").set("Authorization", token);
  assert.equal(get.status, 200);
  assert.deepEqual(get.body.kinds.find((k) => k.kind === "mentorship"), { kind: "mentorship", label: "Mentoria solicitada ou aceita", in_app: true, email: true, push: false });
  const put = await request(app).put("/api/v1/notifications/preferences").set("Authorization", token)
    .send({ preferences: [{ kind: "mentorship", channel: "email", enabled: false }] });
  assert.equal(put.status, 200);
  assert.equal(put.body.kinds.find((k) => k.kind === "mentorship").email, false);
  const bad = await request(app).put("/api/v1/notifications/preferences").set("Authorization", token)
    .send({ preferences: [{ kind: "mentorship", channel: "in_app", enabled: false }] });
  assert.equal(bad.status, 400);
});

test("inscrição de push: aceita https e recusa endpoint inválido", async () => {
  const token = await auth();
  const ok = await request(app).post("/api/v1/notifications/push-subscriptions").set("Authorization", token)
    .send({ endpoint: "https://push.test/abc", keys: { p256dh: "k", auth: "a" } });
  assert.equal(ok.status, 201);
  const bad = await request(app).post("/api/v1/notifications/push-subscriptions").set("Authorization", token)
    .send({ endpoint: "http://inseguro.test/x", keys: { p256dh: "k", auth: "a" } });
  assert.equal(bad.status, 400);
  const del = await request(app).delete("/api/v1/notifications/push-subscriptions").set("Authorization", token).send({ endpoint: "https://push.test/abc" });
  assert.equal(del.status, 204);
});

test("convite .ics da reunião", async () => {
  const res = await request(app).get(`/api/v1/meetings/${MEETING}/ics`).set("Authorization", await auth());
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /text\/calendar/);
  assert.match(res.text, /BEGIN:VCALENDAR/);
  const missing = await request(app).get("/api/v1/meetings/00000000-0000-4000-8000-000000000000/ics").set("Authorization", await auth());
  assert.equal(missing.status, 404);
});

test("download só assina arquivo escaneado e limpo", async () => {
  const token = await auth();
  const clean = await request(app).get("/api/projects/p-1/files/f-clean/download").set("Authorization", token);
  assert.equal(clean.status, 200);
  assert.equal(clean.body.url, "https://signed.test/p-1/ok.pdf");
  const pending = await request(app).get("/api/projects/p-1/files/f-pending/download").set("Authorization", token);
  assert.equal(pending.status, 423);
  assert.match(pending.body.error, /verificação/);
  const infected = await request(app).get("/api/projects/p-1/files/f-eicar/download").set("Authorization", token);
  assert.equal(infected.status, 403);
  assert.equal(infected.body.error, "Arquivo bloqueado pelo antivírus.");
  assert.equal(infected.body.url, undefined);
});
