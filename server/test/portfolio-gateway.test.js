import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import request from "supertest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { STUDENT, portfolioDb, fixtureProvider } from "./helpers/portfolio-world.js";

const SUPA = "http://127.0.0.1:9";
let jwksServer, app, privateKey, db, runGeneration;

before(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256", use: "sig" };
  jwksServer = http.createServer((_req, res) => res.end(JSON.stringify({ keys: [jwk] })));
  await new Promise((r) => jwksServer.listen(0, r));
  Object.assign(process.env, {
    NODE_ENV: "test", SUPABASE_URL: SUPA, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "sec",
    SUPABASE_JWKS_URL: `http://127.0.0.1:${jwksServer.address().port}`, ALLOWED_ORIGINS: "https://withub.onrender.com",
    PUBLIC_API_URL: "https://api.withub.test", PUBLIC_APP_URL: "https://withub.test", AI_MODEL: "fixture-model",
  });
  const [{ createApp }, { portfolioRouter }, { portfolioPublicRouter, shareRouter }, gen] = await Promise.all([
    import("../src/app.js"), import("../src/modules/portfolio/routes.js"), import("../src/modules/portfolio/public-routes.js"),
    import("../src/modules/portfolio/generator.js"),
  ]);
  runGeneration = gen.runGeneration;
  db = portfolioDb();
  const userDbFor = () => db;
  app = createApp({
    db, queue: { health: async () => [{}] }, store: { ping: async () => true, store: { kind: "memory" } },
    modules: {
      portfolio: portfolioRouter({ db, userDbFor }),
      portfolioPublic: portfolioPublicRouter({ db }),
      share: shareRouter({ db }),
    },
  });
});
after(() => jwksServer.close());

const auth = async (sub = STUDENT) => `Bearer ${await new SignJWT({ email: "a@b.c" })
  .setProtectedHeader({ alg: "ES256", kid: "k1" }).setSubject(sub)
  .setIssuer(`${SUPA}/auth/v1`).setAudience("authenticated").setExpirationTime("5m").sign(privateKey)}`;

const minimalDraft = (fontes) => {
  const id = (tipo) => fontes.find((f) => f.tipo === tipo)?.id;
  const project = fontes.find((f) => f.tipo === "project" && f.dados.titulo === "Rover autônomo");
  return {
    resumo: { text: "Estudante de Engenharia de Computação.", sourceIds: [id("profile")] },
    formacao: [{ text: "Engenharia de Computação, ITA.", sourceIds: [id("profile")] }],
    projetos: [{ projectSourceId: project.id, titulo: "x", papel: { text: "Responsável.", sourceIds: [project.id] }, descricao: { text: "Rover com LiDAR.", sourceIds: [project.id] }, resultados: [] }],
    competencias: [], mentoriasRecebidas: [], premiosEEventos: [], idiomas: [],
  };
};

test("rotas do portfólio exigem login; as públicas não", async () => {
  assert.equal((await request(app).post("/api/v1/portfolio/generate")).status, 401);
  assert.equal((await request(app).get("/api/v1/portfolio")).status, 401);
  assert.equal((await request(app).get("/api/v1/p/nao-existe")).status, 404);
});

test("fluxo completo: gerar, revisar, publicar e abrir /p/:slug, PDF, imagem e link de compartilhamento", async () => {
  const token = await auth();
  const gen = await request(app).post("/api/v1/portfolio/generate").set("Authorization", token);
  assert.equal(gen.status, 202);
  assert.equal(gen.body.status, "generating");

  // O worker processa o evento com uma resposta gravada (sem chamar o LLM).
  await runGeneration(db, fixtureProvider(minimalDraft), { id: "e1", payload: db.emitted.at(-1).p_payload }, { info() {}, warn() {} });

  const version = await request(app).get(`/api/v1/portfolio/versions/${gen.body.versionId}`).set("Authorization", token);
  assert.equal(version.status, 200);
  assert.equal(version.body.status, "draft");
  const sourceIds = new Set(version.body.sources.map((s) => s.id));
  assert.ok(version.body.content.formacao.every((it) => it.sourceIds.every((id) => sourceIds.has(id))));
  assert.ok(version.body.sources.every((s) => s.label));

  const content = { ...version.body.content, resumo: { ...version.body.content.resumo, text: "Resumo revisado." } };
  assert.equal((await request(app).patch(`/api/v1/portfolio/versions/${gen.body.versionId}`).set("Authorization", token).send({ content })).status, 200);

  const bad = await request(app).post(`/api/v1/portfolio/versions/${gen.body.versionId}/publish`).set("Authorization", token).send({ visibility: "link", slug: "Com Espaço" });
  assert.equal(bad.status, 400);
  const pub = await request(app).post(`/api/v1/portfolio/versions/${gen.body.versionId}/publish`).set("Authorization", token).send({ visibility: "link", slug: "bia-souza" });
  assert.equal(pub.status, 200);
  assert.equal(pub.body.pageUrl, "https://withub.test/p/bia-souza");

  const page = await request(app).get("/api/v1/p/bia-souza");
  assert.equal(page.status, 200);
  assert.equal(page.body.content.resumo.text, "Resumo revisado.");
  assert.equal(page.headers["x-robots-tag"], "noindex");
  assert.equal(page.body.portfolioId, undefined);

  const pdf = await request(app).get("/api/v1/p/bia-souza/pdf").buffer(true).parse((res, cb) => { const chunks = []; res.on("data", (c) => chunks.push(c)); res.on("end", () => cb(null, Buffer.concat(chunks))); });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers["content-type"], "application/pdf");
  assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
  assert.ok(db.storageFiles.get("withub-portfolio-renders").size >= 1, "PDF guardado por versão");

  const og = await request(app).get("/api/v1/p/bia-souza/og.png").buffer(true).parse((res, cb) => { const chunks = []; res.on("data", (c) => chunks.push(c)); res.on("end", () => cb(null, Buffer.concat(chunks))); });
  assert.equal(og.status, 200);
  assert.equal(og.headers["content-type"], "image/png");

  const share = await request(app).get("/share/p/bia-souza");
  assert.equal(share.status, 200);
  assert.match(share.text, /og:image" content="https:\/\/api\.withub\.test\/api\/v1\/p\/bia-souza\/og\.png"/);
  assert.match(share.text, /application\/ld\+json/);
  assert.match(share.text, /url=https:\/\/withub\.test\/p\/bia-souza/);
});

test("importação do Lattes valida o tipo e o conteúdo", async () => {
  const token = await auth();
  const missing = await request(app).post("/api/v1/portfolio/import/lattes").set("Authorization", token).set("Content-Type", "application/xml").send("<outro/>");
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /Lattes/);
});

test("excluir o portfólio (LGPD) e a página pública some", async () => {
  const token = await auth();
  const del = await request(app).delete("/api/v1/portfolio").set("Authorization", token);
  assert.equal(del.status, 200);
  assert.equal((await request(app).get("/api/v1/p/bia-souza")).status, 404);
});
