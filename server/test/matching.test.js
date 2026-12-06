import { test } from "node:test";
import assert from "node:assert/strict";
import { silentLog } from "./helpers/env.js";
import { createFakeDb } from "./helpers/fake-db.js";
import { recordedFetch } from "./helpers/ai-fixtures.js";

const { projectEmbeddingText, mentorEmbeddingText, suggestionReason, contentHash } = await import("../src/modules/matching/text.js");
const { upsertEmbedding, embedProject, getMentorSuggestions } = await import("../src/modules/matching/service.js");
const { matchingHandlers } = await import("../src/modules/matching/handlers.js");
const { createVoyageEmbedder } = await import("../src/core/ai/voyage.js");
const { PermanentAiError } = await import("../src/core/ai/provider.js");

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const MENTOR_A = "33333333-3333-4333-8333-333333333333";
const MENTOR_B = "44444444-4444-4444-8444-444444444444";
const MODEL = "voyage-3.5";

function fakeEmbedder() {
  const calls = [];
  return { model: MODEL, dimensions: 4, calls, async embed(texts) { calls.push(texts); return { vectors: texts.map(() => [1, 0, 0, 0]), tokens: 10 }; } };
}

// Mundo do projeto de robótica: o dono, outro estudante e dois mentores.
function world({ withEmbedding = true, rows } = {}) {
  const rpcCalls = [];
  const tables = {
    projects: [{ id: "p-robo", owner_id: OWNER, title: "Braço robótico", description: "Braço com Arduino e servomotores.", category: "engineering", seeking_mentor: true, deleted_at: null }],
    project_tags: [
      { project_id: "p-robo", label: "Robótica", sort_order: 0 },
      { project_id: "p-robo", label: "Arduino", sort_order: 1 },
    ],
    profiles: [{ id: OWNER, role: "student" }, { id: OTHER, role: "student" }, { id: MENTOR_A, role: "mentor" }, { id: MENTOR_B, role: "mentor" }],
    mentor_profiles: [{ user_id: MENTOR_A, position: "Engenheira", specialties: ["Robótica educacional", "Eletrônica"], bio: "", steam_areas: ["engineering"] }],
    embeddings: withEmbedding ? [{ entity_type: "project", entity_id: "p-robo", model: MODEL, content_hash: "x" }] : [],
  };
  const db = createFakeDb(tables, {
    rpc: {
      match_mentors: (args) => {
        rpcCalls.push(args);
        return rows ?? [
          { mentor_id: MENTOR_A, full_name: "Ana Mentora", mentor_position: "Engenheira", institution: "USP", specialties: ["Robótica educacional", "Eletrônica"], steam_areas: ["engineering"], similarity: 0.83123, same_area: true, active_count: 1, score: 0.93 },
          { mentor_id: MENTOR_B, full_name: "Bruno Mentor", mentor_position: "Artista", institution: "UFMG", specialties: ["Pintura"], steam_areas: ["arts"], similarity: 0.41, same_area: false, active_count: 0, score: 0.41 },
        ];
      },
    },
  });
  // Cliente "do usuário": simula a RLS só no que importa aqui (projeto privado visível ao dono e mentores).
  const userDbFor = (viewer, { canSee = true } = {}) => createFakeDb({
    projects: canSee ? tables.projects.map((p) => ({ ...p })) : [],
    profiles: tables.profiles.filter((p) => p.id === viewer),
  });
  return { db, tables, rpcCalls, userDbFor };
}

test("texto do projeto junta título, descrição e tags; o do mentor, cargo, especialidades e áreas", () => {
  const text = projectEmbeddingText({ title: "Braço", description: "Com Arduino", category: "engineering", tags: ["Robótica"] });
  assert.match(text, /Engenharia/);
  assert.match(text, /Tags: Robótica/);
  const m = mentorEmbeddingText({ position: "Engenheira", specialties: ["Robótica"], bio: "Professora", steam_areas: ["engineering", "technology"] });
  assert.match(m, /Especialidades: Robótica/);
  assert.match(m, /Áreas STEAM: Engenharia, Tecnologia/);
  assert.equal(contentHash("a"), contentHash("a"));
  assert.notEqual(contentHash("a"), contentHash("b"));
});

test("motivo da sugestão: especialidade relacionada à tag e mesma área STEAM", () => {
  const reason = suggestionReason({ tags: ["Robótica", "Arduino"], category: "engineering" }, { specialties: ["Robótica educacional", "Pintura"], steamAreas: ["engineering"] });
  assert.deepEqual(reason.commonTerms, [{ specialty: "Robótica educacional", tags: ["Robótica"] }]);
  assert.equal(reason.sameArea, true);
  assert.match(reason.text, /Robótica educacional/);
  assert.match(reason.text, /mesma área STEAM \(Engenharia\)/);
  const none = suggestionReason({ tags: ["Arduino"], category: "engineering" }, { specialties: ["Pintura"], steamAreas: ["arts"] });
  assert.equal(none.commonTerms.length, 0);
  assert.match(none.text, /semelhante/);
});

test("embedding é idempotente: texto igual não chama a IA de novo", async () => {
  const { db } = world({ withEmbedding: false });
  const embedder = fakeEmbedder();
  assert.equal(await embedProject(db, embedder, "p-robo"), "updated");
  assert.equal(await embedProject(db, embedder, "p-robo"), "unchanged");
  assert.equal(embedder.calls.length, 1);
  assert.equal(db.tables.embeddings.length, 1);
  assert.equal(db.tables.embeddings[0].vector, "[1,0,0,0]");
  // Mudou a descrição → novo vetor no mesmo registro.
  db.tables.projects[0].description = "Agora com visão computacional.";
  assert.equal(await embedProject(db, embedder, "p-robo"), "updated");
  assert.equal(db.tables.embeddings.length, 1);
  assert.equal(await upsertEmbedding(db, embedder, { entityType: "mentor", entityId: MENTOR_A, text: "x" }), "updated");
});

test("Voyage: pedido com modelo e dimensão certos e vetores na ordem do índice (resposta gravada)", async () => {
  const { fetchImpl, calls } = recordedFetch("voyage-embeddings");
  const embedder = createVoyageEmbedder({ apiKey: "vk", model: MODEL, dimensions: 4, fetchImpl });
  const { vectors, tokens } = await embedder.embed(["a", "b"]);
  assert.deepEqual(vectors, [[0.9, 0.1, 0.0, 0.2], [0.1, 0.2, 0.3, 0.4]]);
  assert.equal(tokens, 57);
  assert.equal(calls[0].url, "https://api.voyageai.com/v1/embeddings");
  assert.equal(calls[0].init.headers.Authorization, "Bearer vk");
  assert.deepEqual(calls[0].body, { input: ["a", "b"], model: MODEL, input_type: "document", output_dimension: 4 });
});

test("Voyage: chave inválida é erro permanente; 5xx pode ser tentado de novo; sem chave não chama a rede", async () => {
  await assert.rejects(createVoyageEmbedder({ apiKey: "vk", dimensions: 4, fetchImpl: recordedFetch("voyage-embeddings", { status: 401 }).fetchImpl }).embed(["a"]), PermanentAiError);
  await assert.rejects(createVoyageEmbedder({ apiKey: "vk", dimensions: 4, fetchImpl: recordedFetch("voyage-embeddings", { status: 503 }).fetchImpl }).embed(["a"]),
    (err) => !(err instanceof PermanentAiError));
  const net = recordedFetch("voyage-embeddings");
  await assert.rejects(createVoyageEmbedder({ apiKey: "", dimensions: 4, fetchImpl: net.fetchImpl }).embed(["a"]), PermanentAiError);
  assert.equal(net.calls.length, 0);
  // Dimensão diferente da coluna = erro permanente.
  await assert.rejects(createVoyageEmbedder({ apiKey: "vk", dimensions: 1024, fetchImpl: recordedFetch("voyage-embeddings").fetchImpl }).embed(["a", "b"]), PermanentAiError);
});

test("projeto de robótica recebe mentora de robótica com o motivo; limite de mentorias vai para a busca", async () => {
  const { db, rpcCalls, userDbFor } = world();
  const result = await getMentorSuggestions({ db, userDb: userDbFor(OWNER), user: { id: OWNER }, projectId: "p-robo", limit: 5, model: MODEL, maxActive: 3 });
  assert.equal(result.status, "ready");
  assert.equal(result.items[0].mentorId, MENTOR_A);
  assert.equal(result.items[0].similarity, 0.8312);
  assert.match(result.items[0].reason.text, /Robótica educacional/);
  assert.equal(result.items[0].reason.sameArea, true);
  assert.deepEqual(rpcCalls[0], { p_project_id: "p-robo", p_model: MODEL, p_limit: 5, p_max_active: 3 });
});

test("sugestões: dono e mentores veem; outro estudante não; projeto invisível dá 404; sem vetor ainda = processing", async () => {
  const { db, userDbFor } = world();
  const ask = (viewer, opts) => getMentorSuggestions({ db, userDb: userDbFor(viewer, opts), user: { id: viewer }, projectId: "p-robo", limit: 5, model: MODEL, maxActive: 5 });
  assert.equal((await ask(MENTOR_B)).status, "ready");
  await assert.rejects(ask(OTHER), { status: 403 });
  await assert.rejects(ask(MENTOR_B, { canSee: false }), { status: 404 });
  const empty = world({ withEmbedding: false });
  const pending = await getMentorSuggestions({ db: empty.db, userDb: empty.userDbFor(OWNER), user: { id: OWNER }, projectId: "p-robo", limit: 5, model: MODEL, maxActive: 5 });
  assert.deepEqual(pending, { status: "processing", items: [] });
  assert.ok(!empty.db.calls.includes("rpc:match_mentors"));
});

test("handlers: geram vetor nos eventos; sem chave de IA só registram (sem DLQ); mentor inexistente é ignorado", async () => {
  const { db } = world({ withEmbedding: false });
  const embedder = fakeEmbedder();
  const handlers = matchingHandlers({ db, embedder });
  const ctx = { log: silentLog };
  assert.equal(await handlers["project.created"]({ projectId: "p-robo", payload: {} }, ctx), "updated");
  assert.equal(await handlers["project.updated"]({ projectId: "p-robo", payload: { fields: ["tags"] } }, ctx), "unchanged");
  assert.equal(await handlers["mentor.updated"]({ payload: { mentorId: MENTOR_A } }, ctx), "updated");
  assert.equal(await handlers["mentor.updated"]({ payload: { mentorId: OTHER } }, ctx), "skipped");
  const noKey = matchingHandlers({ db, embedder: { model: MODEL, embed: async () => { throw new PermanentAiError("AI_EMBEDDING_API_KEY não configurada."); } } });
  db.tables.projects[0].title = "Novo título";
  assert.equal(await noKey["project.updated"]({ projectId: "p-robo", payload: { fields: ["title"] } }, ctx), "skipped");
  const down = matchingHandlers({ db, embedder: { model: MODEL, embed: async () => { throw new Error("503"); } } });
  await assert.rejects(down["project.updated"]({ projectId: "p-robo", payload: { fields: ["title"] } }, ctx));
});
