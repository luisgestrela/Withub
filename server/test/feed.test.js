import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakeDb, makeProjects } from "./helpers/fake-db.js";

process.env.SUPABASE_URL ||= "http://127.0.0.1:9";
process.env.SUPABASE_PUBLISHABLE_KEY ||= "pub";
process.env.SUPABASE_SECRET_KEY ||= "sec";
process.env.NODE_ENV = "test";

const { encodeCursor, decodeCursor, feedQuerySchema, DEFAULT_LIMIT } = await import("../src/modules/feed/schemas.js");
const { getFeedPage, loadPublicPage } = await import("../src/modules/feed/service.js");
const { createCache, createMemoryStore } = await import("../src/core/cache.js");

const parse = (q) => feedQuerySchema.parse(q);

async function walk(db, query = {}, cache = createCache(createMemoryStore())) {
  const seen = [];
  let cursor;
  do {
    const q = parse({ ...query, ...(cursor ? { cursor } : {}) });
    const page = await getFeedPage({ db, userDb: db, cache, ttlMs: 30_000, userId: "u-1", query: q });
    seen.push(...page.items.map((item) => item.id));
    cursor = page.nextCursor;
  } while (cursor);
  return seen;
}

test("cursor vai e volta sem perder informação", () => {
  const cursor = encodeCursor({ published_at: "2026-01-01T00:00:00.000Z", id: "p-1" });
  assert.deepEqual(decodeCursor(cursor), { publishedAt: "2026-01-01T00:00:00.000Z", id: "p-1" });
});

test("cursor adulterado é recusado", () => {
  assert.equal(decodeCursor("nao-e-base64-valido"), null);
  assert.equal(decodeCursor(Buffer.from('["x","p-1"]').toString("base64url")), null);
  assert.equal(decodeCursor(Buffer.from('["2026-01-01T00:00:00Z","p-1\\",id.gt.0"]').toString("base64url")), null);
  assert.throws(() => parse({ cursor: "abc" }));
});

test("limite padrão é 20 e o máximo é 100", () => {
  assert.equal(parse({}).limit, DEFAULT_LIMIT);
  assert.equal(parse({ limit: "100" }).limit, 100);
  assert.throws(() => parse({ limit: "101" }));
  assert.throws(() => parse({ limit: "0" }));
});

test("categoria precisa ser uma área STEAM", () => {
  assert.equal(parse({ category: "arts" }).category, "arts");
  assert.throws(() => parse({ category: "culinaria" }));
});

test("primeira página tem 20 itens e cursor para a próxima", async () => {
  const db = createFakeDb({ project_feed: makeProjects(45) });
  const page = await loadPublicPage(db, parse({}));
  assert.equal(page.items.length, 20);
  assert.ok(page.nextCursor);
});

test("percorrer todas as páginas não duplica nem pula projetos", async () => {
  const projects = makeProjects(45);
  const seen = await walk(createFakeDb({ project_feed: projects }));
  assert.equal(seen.length, 45);
  assert.equal(new Set(seen).size, 45);
  const expected = [...projects].sort((a, b) => (b.published_at.localeCompare(a.published_at)) || b.id.localeCompare(a.id)).map((p) => p.id);
  assert.deepEqual(seen, expected);
});

test("publicação nova entre uma página e outra não desloca a paginação", async () => {
  const projects = makeProjects(30);
  const db = createFakeDb({ project_feed: projects });
  const cache = createCache(createMemoryStore());
  const first = await getFeedPage({ db, userDb: db, cache, ttlMs: 30_000, userId: "u-1", query: parse({}) });
  projects.push({ id: "p-novo", visibility: "public", category: "arts", published_at: "2027-01-01T00:00:00.000Z" });
  const second = await getFeedPage({ db, userDb: db, cache, ttlMs: 30_000, userId: "u-1", query: parse({ cursor: first.nextCursor }) });
  const ids = [...first.items, ...second.items].map((i) => i.id);
  assert.equal(new Set(ids).size, 30);
  assert.ok(!ids.includes("p-novo"));
});

test("filtro por categoria pagina só aquela área", async () => {
  const seen = await walk(createFakeDb({ project_feed: makeProjects(45) }), { category: "science", limit: "4" });
  assert.equal(seen.length, 15);
});

test("só projetos públicos aparecem", async () => {
  const projects = makeProjects(5);
  projects[0].visibility = "internal";
  const seen = await walk(createFakeDb({ project_feed: projects }));
  assert.equal(seen.length, 4);
});

test("imagens assinadas só dos itens da página, em uma chamada", async () => {
  const projects = makeProjects(25);
  const images = projects.map((p) => ({ project_id: p.id, storage_path: `${p.id}/capa.jpg`, sort_order: 0 }));
  const db = createFakeDb({ project_feed: projects, project_images: images });
  const page = await loadPublicPage(db, parse({ limit: "5" }));
  assert.equal(db.calls.filter((c) => c === "sign").length, 1);
  assert.equal(page.items.length, 5);
  for (const item of page.items) assert.deepEqual(item.image_urls, [`https://signed.test/${item.id}/capa.jpg`]);
});

test("curtidas do usuário são marcadas só para ele e o selo de repost traz o nome", async () => {
  const projects = makeProjects(3);
  const db = createFakeDb({
    project_feed: projects,
    project_likes: [{ project_id: projects[0].id, user_id: "u-1" }, { project_id: projects[1].id, user_id: "u-2" }],
    project_reposts: [{ project_id: projects[1].id, user_id: "u-2", created_at: "2026-02-01T00:00:00Z" }],
    profiles: [{ id: "u-2", full_name: "Ana Souza" }],
  });
  const page = await getFeedPage({ db, userDb: db, cache: createCache(createMemoryStore()), ttlMs: 30_000, userId: "u-1", query: parse({}) });
  const byId = Object.fromEntries(page.items.map((i) => [i.id, i]));
  assert.equal(byId[projects[0].id].liked_by_me, true);
  assert.equal(byId[projects[1].id].liked_by_me, false);
  assert.deepEqual(byId[projects[1].id].reposted_by.map((r) => r.name), ["Ana Souza"]);
});

test("cache com single flight: requisições simultâneas fazem uma consulta só", async () => {
  const db = createFakeDb({ project_feed: makeProjects(10) });
  const cache = createCache(createMemoryStore());
  const query = parse({});
  await Promise.all(Array.from({ length: 5 }, () => getFeedPage({ db, userDb: db, cache, ttlMs: 30_000, userId: "u-1", query })));
  assert.equal(db.calls.filter((c) => c === "project_feed").length, 1);
});

test("fresh=1 limpa o cache do feed", async () => {
  const projects = makeProjects(2);
  const db = createFakeDb({ project_feed: projects });
  const cache = createCache(createMemoryStore());
  await getFeedPage({ db, userDb: db, cache, ttlMs: 30_000, userId: "u-1", query: parse({}) });
  projects.push({ id: "p-zzzz", visibility: "public", category: "arts", published_at: "2027-01-01T00:00:00.000Z" });
  const cached = await getFeedPage({ db, userDb: db, cache, ttlMs: 30_000, userId: "u-1", query: parse({}) });
  assert.equal(cached.items.length, 2);
  const fresh = await getFeedPage({ db, userDb: db, cache, ttlMs: 30_000, userId: "u-1", query: parse({ fresh: "1" }) });
  assert.equal(fresh.items.length, 3);
});

test("cache em memória expira pelo TTL", async () => {
  const store = createMemoryStore();
  await store.set("k", 1, 5);
  assert.equal(await store.get("k"), 1);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(await store.get("k"), undefined);
});

test("Redis fora do ar não derruba a leitura", async () => {
  const broken = { kind: "redis", get: async () => { throw new Error("down"); }, set: async () => { throw new Error("down"); }, del: async () => {}, delPrefix: async () => {}, ping: async () => false };
  const cache = createCache(broken);
  assert.equal(await cache.wrap("k", 1000, async () => 42), 42);
});
