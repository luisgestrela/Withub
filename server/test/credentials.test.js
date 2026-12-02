import { test, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import request from "supertest";
import { createLocalJWKSet, jwtVerify } from "jose";
import { silentLog } from "./helpers/env.js";
import { createFakeDb } from "./helpers/fake-db.js";

// Chave de teste (nunca a de produção), definida antes de importar os módulos.
const { privateKey } = crypto.generateKeyPairSync("ed25519");
process.env.CREDENTIAL_SIGNING_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n");
process.env.PUBLIC_API_URL = "https://api.withub.test";

const { loadSigningKey, jwks } = await import("../src/modules/credentials/keys.js");
const { buildCredential, signCredential } = await import("../src/modules/credentials/credential.js");
const { issueCredential, verifyCode } = await import("../src/modules/credentials/service.js");
const { credentialsRouter, jwksRouter } = await import("../src/modules/credentials/routes.js");
const { errorHandler } = await import("../src/core/errors.js");
const express = (await import("express")).default;

const MENTOR = "b2222222-2222-4222-8222-222222222222";
const world = (status = "provisional") => createFakeDb({
  project_licenses: [{ project_id: "p-1", code: "WH-2026-ABC123", license_type: "Licença WitHub de Portfólio Acadêmico", holder_name: "Bia Souza", issued_at: "2026-03-01T10:00:00Z", status }],
  projects: [{ id: "p-1", title: "Rover autônomo", description: "DESCRIÇÃO PRIVADA", owner_id: "u-1", deleted_at: null }],
  project_history: [{ project_id: "p-1", kind: "decision", to_stage: "approved", author_id: MENTOR }],
  profiles: [{ id: MENTOR, full_name: "Carlos Mentor", email: "carlos@withub.test" }],
  project_credentials: [],
}, { unique: { project_credentials: [["project_id"]] } });

let key;
before(async () => { key = await loadSigningKey(); });

test("chave Ed25519 é carregada e publicada no JWKS sem a parte privada", async () => {
  assert.ok(key.kid.length > 20);
  const set = await jwks();
  assert.equal(set.keys.length, 1);
  assert.equal(set.keys[0].crv, "Ed25519");
  assert.equal(set.keys[0].d, undefined);
});

test("credencial Open Badges 3.0 assinada é validada com a chave pública publicada", async () => {
  const credential = buildCredential({ code: "WH-2026-ABC123", holderName: "Bia Souza", projectTitle: "Rover", issuedAt: "2026-06-01T00:00:00Z", approvedBy: ["Carlos Mentor"], issuerUrl: "https://api.withub.test", appUrl: "https://withub.test" });
  assert.deepEqual(credential.type, ["VerifiableCredential", "OpenBadgeCredential"]);
  const jwt = await signCredential(credential, key);
  const { payload, protectedHeader } = await jwtVerify(jwt, createLocalJWKSet(await jwks()), { issuer: "https://api.withub.test" });
  assert.equal(protectedHeader.alg, "EdDSA");
  assert.equal(protectedHeader.typ, "vc+jwt");
  assert.equal(payload.credentialSubject.name, "Bia Souza");
  // Adulterar o conteúdo invalida a assinatura.
  const [h, p, s] = jwt.split(".");
  const forged = Buffer.from(JSON.stringify({ ...payload, credentialSubject: { ...payload.credentialSubject, name: "Outra Pessoa" } })).toString("base64url");
  await assert.rejects(jwtVerify(`${h}.${forged}.${s}`, createLocalJWKSet(await jwks())));
  void p;
});

test("aprovação emite a credencial e a licença passa a issued; repetir não reemite", async () => {
  const db = world();
  assert.equal(await issueCredential(db, "p-1", silentLog, { key, appUrl: "https://withub.test" }), "issued");
  assert.equal(db.tables.project_licenses[0].status, "issued");
  assert.equal(db.tables.project_credentials.length, 1);
  assert.match(db.tables.project_credentials[0].credential.credentialSubject.achievement.criteria.narrative, /Carlos Mentor/);
  assert.equal(await issueCredential(db, "p-1", silentLog, { key }), "already");
  assert.equal(db.tables.project_credentials.length, 1);
});

test("licença revogada não é reemitida e aparece como revogada", async () => {
  const db = world("revoked");
  assert.equal(await issueCredential(db, "p-1", silentLog, { key }), "revoked");
  const result = await verifyCode(db, "WH-2026-ABC123", "https://withub.test");
  assert.equal(result.status, "revoked");
});

test("verificação mostra só dados públicos", async () => {
  const db = world();
  await issueCredential(db, "p-1", silentLog, { key });
  const result = await verifyCode(db, "WH-2026-ABC123", "https://withub.test");
  assert.equal(result.status, "issued");
  assert.equal(result.holder, "Bia Souza");
  assert.equal(result.project.title, "Rover autônomo");
  assert.deepEqual(result.approvedBy, ["Carlos Mentor"]);
  assert.equal(result.verifyUrl, "https://withub.test/verificar/WH-2026-ABC123");
  const text = JSON.stringify(result);
  assert.ok(!text.includes("DESCRIÇÃO PRIVADA"));
  assert.ok(!text.includes("@"));
  assert.equal(await verifyCode(db, "WH-2026-NAOEXI", "https://withub.test"), null);
  assert.equal(await verifyCode(db, "qualquer-coisa"), null);
});

test("rota pública: 200 sem login, 400 para código inválido e 429 depois de 30 por minuto", async () => {
  const db = world("issued");
  const app = express();
  app.set("trust proxy", 1);
  app.use(jwksRouter());
  app.use("/api/v1", credentialsRouter({ db, limit: 30 }));
  app.use(errorHandler);
  const ok = await request(app).get("/api/v1/verify/WH-2026-ABC123");
  assert.equal(ok.status, 200);
  assert.equal(ok.body.status, "issued");
  assert.equal((await request(app).get("/api/v1/verify/abc")).status, 400);
  assert.equal((await request(app).get("/api/v1/verify/WH-2026-ZZZZZZ")).status, 404);
  for (let i = 0; i < 27; i += 1) await request(app).get("/api/v1/verify/WH-2026-ABC123");
  const blocked = await request(app).get("/api/v1/verify/WH-2026-ABC123");
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /Muitas verificações/);
  const keys = await request(app).get("/.well-known/jwks.json");
  assert.equal(keys.body.keys[0].kid, key.kid);
});
