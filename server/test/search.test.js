import { test } from "node:test";
import assert from "node:assert/strict";
import { silentLog } from "./helpers/env.js";
import { createFakeDb } from "./helpers/fake-db.js";

void silentLog;
const { searchQuerySchema, encodeSearchCursor, decodeSearchCursor } = await import("../src/modules/search/schemas.js");
const { searchProjects, searchMentors } = await import("../src/modules/search/service.js");
const { createPostgresProvider } = await import("../src/modules/search/providers/postgres.js");
const { createSearchProvider } = await import("../src/modules/search/provider.js");

const parse = (q) => searchQuerySchema.parse(q);

test("busca exige ao menos 2 letras e aceita tipo projeto ou mentor", () => {
  assert.throws(() => parse({ q: "a" }));
  assert.equal(parse({ q: "robotica" }).type, "project");
  assert.equal(parse({ q: "robotica", type: "mentor" }).type, "mentor");
  assert.throws(() => parse({ q: "robotica", type: "empresa" }));
  assert.throws(() => parse({ q: "x".repeat(101) }));
});

test("cursor da busca é opaco e recusa adulteração", () => {
  const cursor = encodeSearchCursor(0.912345, "p-abc");
  assert.equal(decodeSearchCursor(cursor), "0.912345|p-abc");
  assert.equal(decodeSearchCursor(Buffer.from("0.5|p-1';drop").toString("base64url")), null);
  assert.throws(() => parse({ q: "robotica", cursor: "lixo" }));
});

test("provider Postgres chama search_projects com o texto, a área e o cursor", async () => {
  const seen = [];
  const db = createFakeDb({}, { rpc: { search_projects: (args) => { seen.push(args); return [{ id: "p-1", score: "1.5" }]; } } });
  const hits = await createPostgresProvider().searchProjects(db, { q: "robotica", category: "technology", cursor: null, limit: 20 });
  assert.deepEqual(seen[0], { p_query: "robotica", p_category: "technology", p_cursor: null, p_limit: 20 });
  assert.deepEqual(hits, [{ id: "p-1", score: 1.5 }]);
});

test("só o provider postgres existe por enquanto", () => {
  assert.equal(createSearchProvider("postgres").name, "postgres");
  assert.throws(() => createSearchProvider("meilisearch"), /desconhecido/);
});

test("resultados de projetos saem na ordem de relevância, com próximo cursor", async () => {
  const provider = { searchProjects: async () => [{ id: "p-2", score: 0.9 }, { id: "p-1", score: 0.7 }, { id: "p-3", score: 0.5 }] };
  const db = createFakeDb({
    project_feed: [{ id: "p-1", title: "Braço robótico" }, { id: "p-2", title: "Robótica educacional" }, { id: "p-3", title: "Outro" }],
    project_images: [{ project_id: "p-2", storage_path: "p-2/a.jpg", sort_order: 0, variants: { 320: "p-2/variants/a-320.webp", 768: "p-2/variants/a-768.webp" } }],
  });
  const result = await searchProjects({ provider, userDb: db, query: parse({ q: "robotica", limit: "2" }) });
  assert.deepEqual(result.items.map((i) => i.id), ["p-2", "p-1"]);
  assert.equal(decodeSearchCursor(result.nextCursor), "0.7|p-1");
  assert.equal(result.items[0].image_urls[0], "https://signed.test/p-2/variants/a-768.webp");
  assert.equal(result.items[0].image_variants[0].webp, true);
});

test("busca de mentores devolve os perfis do diretório", async () => {
  const provider = { searchMentors: async () => [{ id: "m-1", score: 1.2 }] };
  const db = createFakeDb({ mentor_directory: [{ id: "m-1", full_name: "Ana Robótica", specialties: ["Robótica"] }, { id: "m-2", full_name: "Outro" }] });
  const result = await searchMentors({ provider, userDb: db, query: parse({ q: "robotica", type: "mentor" }) });
  assert.deepEqual(result.items.map((i) => i.full_name), ["Ana Robótica"]);
  assert.equal(result.nextCursor, null);
});

test("busca sem resultado não consulta o resto", async () => {
  const db = createFakeDb({});
  const result = await searchProjects({ provider: { searchProjects: async () => [] }, userDb: db, query: parse({ q: "zzz" }) });
  assert.deepEqual(result, { items: [], nextCursor: null });
  assert.equal(db.calls.length, 0);
});
