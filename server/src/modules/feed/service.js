import { unwrap } from "../../core/errors.js";
import { encodeCursor } from "./schemas.js";

export const FEED_CACHE_PREFIX = "feed:v1:";
const MEDIA_BUCKET = "withub-project-media";
const MAX_REPOSTERS = 3;

// Valor para filtros do PostgREST entre aspas (timestamps têm ":" e "+").
const quoted = (value) => `"${String(value).replace(/"/g, "")}"`;

export function feedCacheKey({ cursor, limit, category }) {
  const at = cursor ? `${cursor.publishedAt}|${cursor.id}` : "first";
  return `${FEED_CACHE_PREFIX}${category || "all"}:${limit}:${at}`;
}

// Parte pública de uma página do feed: igual para todo mundo, por isso pode ir para o cache.
// Paginação keyset por (published_at desc, id desc): estável mesmo com publicações novas
// chegando entre uma página e outra (nada duplica nem é pulado).
export async function loadPublicPage(db, { cursor, limit, category }) {
  let query = db.from("project_feed").select("*").eq("visibility", "public");
  if (category) query = query.eq("category", category);
  if (cursor) {
    const at = quoted(cursor.publishedAt), id = quoted(cursor.id);
    query = query.or(`published_at.lt.${at},and(published_at.eq.${at},id.lt.${id})`);
  }
  const rows = unwrap(await query
    .order("published_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1));

  const page = rows.slice(0, limit);
  const nextCursor = rows.length > limit ? encodeCursor(page[page.length - 1]) : null;
  const ids = page.map((row) => row.id);
  if (!ids.length) return { items: [], nextCursor: null };

  const [teams, imageRows, reposts] = await Promise.all([
    db.from("project_team").select("project_id,mentor_id,mentor_name,status,role").in("project_id", ids),
    db.from("project_images").select("project_id,storage_path,sort_order").in("project_id", ids).order("sort_order"),
    db.from("project_reposts").select("project_id,user_id,created_at").in("project_id", ids)
      .order("created_at", { ascending: false }).limit(ids.length * MAX_REPOSTERS * 4),
  ]);
  const teamRows = unwrap(teams), paths = unwrap(imageRows), repostRows = unwrap(reposts);

  // Assina só as imagens desta página, em uma única chamada.
  const signed = paths.length
    ? unwrap(await db.storage.from(MEDIA_BUCKET).createSignedUrls(paths.map((p) => p.storage_path), 3600))
    : [];
  const urlByPath = new Map(signed.map((item) => [item.path, item.signedUrl]));

  // Nomes de quem repostou (selo "repostado por..." no card).
  const reposterIds = [...new Set(repostRows.map((r) => r.user_id))];
  const names = reposterIds.length
    ? new Map(unwrap(await db.from("profiles").select("id,full_name").in("id", reposterIds)).map((p) => [p.id, p.full_name]))
    : new Map();

  const items = page.map((row) => {
    const imageUrls = [];
    for (const item of paths) if (item.project_id === row.id) imageUrls[item.sort_order] = urlByPath.get(item.storage_path) || null;
    return {
      ...row,
      image_urls: imageUrls.filter((url) => url !== undefined),
      team: teamRows.filter((t) => t.project_id === row.id)
        .map((t) => ({ mentor_id: t.mentor_id, mentor_name: t.mentor_name, status: t.status, role: t.role })),
      reposted_by: repostRows.filter((r) => r.project_id === row.id).slice(0, MAX_REPOSTERS)
        .map((r) => ({ user_id: r.user_id, name: names.get(r.user_id) || "Usuário", at: r.created_at })),
    };
  });
  return { items, nextCursor };
}

// Parte de cada usuário (nunca vai para o cache): o que ele curtiu e repostou nesta página.
// Lida com o cliente "como o usuário", então a RLS continua valendo.
export async function loadViewerState(userDb, userId, ids) {
  if (!ids.length) return { liked: new Set(), reposted: new Set() };
  const [likes, reposts] = await Promise.all([
    userDb.from("project_likes").select("project_id").eq("user_id", userId).in("project_id", ids),
    userDb.from("project_reposts").select("project_id").eq("user_id", userId).in("project_id", ids),
  ]);
  return {
    liked: new Set(unwrap(likes).map((r) => r.project_id)),
    reposted: new Set(unwrap(reposts).map((r) => r.project_id)),
  };
}

export async function getFeedPage({ db, userDb, cache, ttlMs, userId, query }) {
  if (query.fresh === "1") await cache.delPrefix(FEED_CACHE_PREFIX);
  const page = await cache.wrap(feedCacheKey(query), ttlMs, () => loadPublicPage(db, query));
  const viewer = await loadViewerState(userDb, userId, page.items.map((item) => item.id));
  return {
    items: page.items.map((item) => ({ ...item, liked_by_me: viewer.liked.has(item.id), reposted_by_me: viewer.reposted.has(item.id) })),
    nextCursor: page.nextCursor,
  };
}
