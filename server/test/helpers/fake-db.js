// Supabase falso para testes: implementa só o pedaço da API de consulta que o
// backend usa (select, eq, in, or keyset, order, limit, maybeSingle, storage).
export function createFakeDb(tables = {}) {
  const calls = [];

  function builder(table) {
    let rows = [...(tables[table] || [])];
    const sorts = [];
    let max = Infinity, single = false;
    const api = {
      select() { return api; },
      eq(col, value) { rows = rows.filter((r) => r[col] === value); return api; },
      in(col, values) { rows = rows.filter((r) => values.includes(r[col])); return api; },
      // Só o formato que o feed usa: published_at.lt."X",and(published_at.eq."X",id.lt."Y")
      or(expr) {
        const m = expr.match(/^published_at\.lt\."([^"]+)",and\(published_at\.eq\."([^"]+)",id\.lt\."([^"]+)"\)$/);
        if (!m) throw new Error(`filtro or não suportado: ${expr}`);
        const [, at, , id] = m;
        rows = rows.filter((r) => r.published_at < at || (r.published_at === at && r.id < id));
        return api;
      },
      order(col, { ascending = true } = {}) { sorts.push([col, ascending]); return api; },
      limit(n) { max = n; return api; },
      maybeSingle() { single = true; return api; },
      then(resolve, reject) {
        try {
          calls.push(table);
          let out = [...rows].sort((a, b) => {
            for (const [col, asc] of sorts) {
              if (a[col] < b[col]) return asc ? -1 : 1;
              if (a[col] > b[col]) return asc ? 1 : -1;
            }
            return 0;
          }).slice(0, max);
          resolve({ data: single ? out[0] ?? null : out, error: null });
        } catch (err) {
          reject(err);
        }
      },
    };
    return api;
  }

  return {
    calls,
    from: (table) => builder(table),
    storage: {
      from: () => ({
        async createSignedUrls(paths) {
          calls.push("sign");
          return { data: paths.map((path) => ({ path, signedUrl: `https://signed.test/${path}` })), error: null };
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
