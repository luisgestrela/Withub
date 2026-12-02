import { unwrap } from "../../core/errors.js";
import { signProjectImages } from "../../core/media-urls.js";
import { encodeSearchCursor } from "./schemas.js";

const MENTOR_COLUMNS = "id,full_name,institution,avatar_path,position,specialties,steam_areas,bio,education,experience,links";

// Corta a página (o provider devolve limit+1) e monta o próximo cursor.
function paginate(hits, limit) {
  const page = hits.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = hits.length > limit && last ? encodeSearchCursor(last.score, last.id) : null;
  return { page, nextCursor };
}

const inOrder = (rows, page) => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return page.map((hit) => byId.get(hit.id)).filter(Boolean);
};

// Busca de projetos: ids e relevância vêm do provider; os dados vêm da view project_feed
// lida como o usuário (RLS), no mesmo formato dos itens do feed.
export async function searchProjects({ provider, userDb, query }) {
  const hits = await provider.searchProjects(userDb, query);
  const { page, nextCursor } = paginate(hits, query.limit);
  if (!page.length) return { items: [], nextCursor: null };
  const ids = page.map((hit) => hit.id);
  const [rows, teams, imageRows] = await Promise.all([
    userDb.from("project_feed").select("*").in("id", ids),
    userDb.from("project_team").select("project_id,mentor_id,mentor_name,status,role").in("project_id", ids),
    userDb.from("project_images").select("project_id,storage_path,sort_order,variants").in("project_id", ids).order("sort_order"),
  ]);
  const images = await signProjectImages(userDb.storage, unwrap(imageRows));
  const teamRows = unwrap(teams);
  const scores = new Map(page.map((hit) => [hit.id, hit.score]));
  const items = inOrder(unwrap(rows), page).map((row) => ({
    ...row,
    score: scores.get(row.id),
    image_urls: images[row.id]?.urls || [],
    image_variants: images[row.id]?.variants || [],
    team: teamRows.filter((t) => t.project_id === row.id)
      .map((t) => ({ mentor_id: t.mentor_id, mentor_name: t.mentor_name, status: t.status, role: t.role })),
  }));
  return { items, nextCursor };
}

// Busca de mentores por nome, cargo, especialidades e áreas STEAM.
export async function searchMentors({ provider, userDb, query }) {
  const hits = await provider.searchMentors(userDb, query);
  const { page, nextCursor } = paginate(hits, query.limit);
  if (!page.length) return { items: [], nextCursor: null };
  const rows = unwrap(await userDb.from("mentor_directory").select(MENTOR_COLUMNS).in("id", page.map((hit) => hit.id)));
  return { items: inOrder(rows, page), nextCursor };
}
