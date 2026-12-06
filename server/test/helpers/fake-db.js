// Supabase falso para testes: implementa só o pedaço da API que o backend usa
// (consultas com filtros, insert/update/delete/upsert, rpc, auth.admin e storage).
export function createFakeDb(tables = {}, { rpc = {}, unique = {}, users = {}, files = {} } = {}) {
  const calls = [];
  const storage = new Map(Object.entries(files).map(([bucket, items]) => [bucket, new Map(Object.entries(items))]));
  const bucketOf = (name) => { if (!storage.has(name)) storage.set(name, new Map()); return storage.get(name); };

  function violatesUnique(table, row) {
    for (const cols of unique[table] || []) {
      if ((tables[table] || []).some((r) => cols.every((c) => r[c] === row[c]))) return true;
    }
    return false;
  }

  function builder(table) {
    tables[table] ||= [];
    const filters = [];
    const sorts = [];
    let max = Infinity, single = false, mode = "select", payload = null, upsertOn = null;
    const match = (r) => filters.every((fn) => fn(r));
    const api = {
      select() { return api; },
      insert(rows) { mode = "insert"; payload = Array.isArray(rows) ? rows : [rows]; return api; },
      update(patch) { mode = "update"; payload = patch; return api; },
      delete() { mode = "delete"; return api; },
      upsert(rows, { onConflict } = {}) { mode = "upsert"; payload = Array.isArray(rows) ? rows : [rows]; upsertOn = onConflict?.split(","); return api; },
      eq(col, value) { filters.push((r) => r[col] === value); return api; },
      neq(col, value) { filters.push((r) => r[col] !== value); return api; },
      gte(col, value) { filters.push((r) => r[col] >= value); return api; },
      in(col, values) { filters.push((r) => values.includes(r[col])); return api; },
      is(col, value) { filters.push((r) => (r[col] ?? null) === value); return api; },
      not(col, op, value) { if (op === "is") filters.push((r) => (r[col] ?? null) !== value); return api; },
      // Só o formato que o feed usa: published_at.lt."X",and(published_at.eq."X",id.lt."Y")
      or(expr) {
        const m = expr.match(/^published_at\.lt\."([^"]+)",and\(published_at\.eq\."([^"]+)",id\.lt\."([^"]+)"\)$/);
        if (!m) throw new Error(`filtro or não suportado: ${expr}`);
        const [, at, , id] = m;
        filters.push((r) => r.published_at < at || (r.published_at === at && r.id < id));
        return api;
      },
      order(col, { ascending = true } = {}) { sorts.push([col, ascending]); return api; },
      limit(n) { max = n; return api; },
      maybeSingle() { single = true; return api; },
      single() { single = true; return api; },
      // Como o cliente real: `then` devolve uma Promise (permite `.then(unwrap)` encadeado).
      then(resolve, reject) {
        const run = () => {
          calls.push(mode === "select" ? table : `${mode}:${table}`);
          const rows = tables[table];
          if (mode === "insert") {
            for (const row of payload) {
              if (violatesUnique(table, row)) return { data: null, error: { code: "23505", message: "duplicate key" } };
              rows.push({ id: row.id || `${table}-${rows.length + 1}`, created_at: new Date().toISOString(), ...row });
            }
            return { data: null, error: null };
          }
          if (mode === "upsert") {
            for (const row of payload) {
              const existing = rows.find((r) => upsertOn.every((c) => r[c] === row[c]));
              if (existing) Object.assign(existing, row); else rows.push({ ...row });
            }
            return { data: null, error: null };
          }
          if (mode === "update") {
            for (const r of rows.filter(match)) Object.assign(r, payload);
            return { data: null, error: null };
          }
          if (mode === "delete") {
            tables[table] = rows.filter((r) => !match(r));
            return { data: null, error: null };
          }
          const out = rows.filter(match).sort((a, b) => {
            for (const [col, asc] of sorts) {
              if (a[col] < b[col]) return asc ? -1 : 1;
              if (a[col] > b[col]) return asc ? 1 : -1;
            }
            return 0;
          }).slice(0, max);
          return { data: single ? out[0] ?? null : out, error: null };
        };
        return new Promise((ok) => ok(run())).then(resolve, reject);
      },
    };
    return api;
  }

  return {
    calls,
    tables,
    storageFiles: storage,
    from: (table) => builder(table),
    async rpc(name, args) {
      calls.push(`rpc:${name}`);
      if (!rpc[name]) return { data: null, error: { message: `rpc ${name} não simulada` } };
      try { return { data: await rpc[name](args), error: null }; } catch (err) { return { data: null, error: { message: err.message } }; }
    },
    auth: {
      admin: {
        async getUserById(id) { return { data: { user: users[id] ? { id, email: users[id] } : null }, error: null }; },
      },
    },
    storage: {
      from: (bucket) => ({
        async createSignedUrls(paths) {
          calls.push("sign");
          return { data: paths.map((path) => ({ path, signedUrl: `https://signed.test/${path}` })), error: null };
        },
        async download(path) {
          const buf = bucketOf(bucket).get(path);
          if (!buf) return { data: null, error: { message: "Object not found" } };
          return { data: { arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }, error: null };
        },
        async upload(path, buffer) { bucketOf(bucket).set(path, Buffer.from(buffer)); return { data: { path }, error: null }; },
        async remove(paths) { for (const p of paths) bucketOf(bucket).delete(p); return { data: null, error: null }; },
        async list(prefix = "", { limit = 100, offset = 0 } = {}) {
          const names = new Map();
          for (const path of bucketOf(bucket).keys()) {
            if (prefix && !path.startsWith(`${prefix}/`)) continue;
            const rest = prefix ? path.slice(prefix.length + 1) : path;
            const [head, ...tail] = rest.split("/");
            names.set(head, tail.length ? { name: head, id: null } : { name: head, id: head, created_at: "2020-01-01T00:00:00Z" });
          }
          return { data: [...names.values()].slice(offset, offset + limit), error: null };
        },
      }),
    },
  };
}

// Gera n projetos públicos; alguns compartilham o mesmo published_at para testar o desempate por id.
export function makeProjects(n, { startAt = Date.UTC(2026, 0, 1), category = "technology" } = {}) {
  return Array.from({ length: n }, (_, i) => ({
    id: `p-${String(i).padStart(4, "0")}`,
    title: `Projeto ${i}`,
    visibility: "public",
    category: i % 3 === 0 ? "science" : category,
    published_at: new Date(startAt + Math.floor(i / 3) * 60_000).toISOString(),
    like_count: i, comment_count: 0, repost_count: 0,
  }));
}
