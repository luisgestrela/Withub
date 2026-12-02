import { Router } from "express";
import { asyncRoute, unwrap } from "../../core/errors.js";
import { admin, forUser } from "../../core/supabase.js";
import { cache } from "../../core/cache.js";
import { config } from "../../core/config.js";

// Rotas da API antiga, mantidas como aliases até o frontend migrar de vez para /api/v1.
// Mesmas respostas de antes; agora usam o adaptador de cache (memória ou Redis).
const MENTOR_COLUMNS = "id,full_name,institution,avatar_path,position,specialties,steam_areas,bio,education,experience,links";
const LEGACY_FEED_KEY = "legacy:feed";
const MENTORS_KEY = "legacy:mentors";

// Feed antigo (sem paginação), usado só por clientes que ainda não migraram.
// Ganhou um teto de 500 itens: nenhuma rota devolve lista sem limite.
async function loadPublicFeed() {
  const rows = unwrap(await admin.from("project_feed").select("*").eq("visibility", "public").order("published_at", { ascending: false }).limit(500));
  const ids = rows.map((row) => row.id);
  if (!ids.length) return { rows, teams: [], images: {}, likes: [], reposts: [] };
  const [teams, imageRows, likes, reposts] = await Promise.all([
    admin.from("project_team").select("project_id,mentor_id,mentor_name,status,role").in("project_id", ids),
    admin.from("project_images").select("project_id,storage_path,sort_order").in("project_id", ids).order("sort_order"),
    admin.from("project_likes").select("project_id,user_id").in("project_id", ids),
    admin.from("project_reposts").select("project_id,user_id,created_at").in("project_id", ids),
  ]);
  const paths = unwrap(imageRows);
  const signed = paths.length
    ? unwrap(await admin.storage.from("withub-project-media").createSignedUrls(paths.map((p) => p.storage_path), 3600))
    : [];
  const urlByPath = new Map(signed.map((item) => [item.path, item.signedUrl]));
  const images = {};
  for (const item of paths) {
    (images[item.project_id] ||= [])[item.sort_order] = urlByPath.get(item.storage_path) || null;
  }
  return { rows, teams: unwrap(teams), images, likes: unwrap(likes), reposts: unwrap(reposts) };
}

export function legacyRouter({ userDbFor = forUser, db = admin } = {}) {
  const router = Router();

  router.get("/feed", asyncRoute(async (req, res) => {
    if (req.query.fresh === "1") await cache.del(LEGACY_FEED_KEY);
    const data = await cache.wrap(LEGACY_FEED_KEY, config.feedTtlMs, loadPublicFeed);
    res.set("Cache-Control", req.query.fresh === "1" ? "no-store" : "private, max-age=15");
    res.json(data);
  }));

  router.get("/mentors", asyncRoute(async (_req, res) => {
    const rows = await cache.wrap(MENTORS_KEY, config.mentorsTtlMs, async () =>
      unwrap(await admin.from("mentor_directory").select(MENTOR_COLUMNS).order("full_name").limit(1000)));
    res.set("Cache-Control", "private, max-age=30");
    res.json(rows);
  }));

  // Download de arquivo restrito: a permissão é checada com o JWT do usuário (RLS);
  // só depois a chave administrativa assina a URL, e só para arquivo escaneado e limpo.
  router.get("/projects/:projectId/files/:fileId/download", asyncRoute(async (req, res) => {
    const { projectId, fileId } = req.params;
    const asUser = userDbFor(req.user.token);
    const { data: file, error } = await asUser.from("project_restricted_files")
      .select("storage_path,original_name,scan_status").eq("project_id", projectId).eq("id", fileId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!file) return res.status(404).json({ error: "Arquivo não encontrado ou sem permissão." });
    if (file.scan_status === "infected") return res.status(403).json({ error: "Arquivo bloqueado pelo antivírus." });
    if (file.scan_status !== "clean") return res.status(423).json({ error: "Arquivo em verificação de segurança. Tente de novo em alguns minutos." });
    const { data, error: signError } = await db.storage.from("withub-project-files").createSignedUrl(file.storage_path, 120);
    if (signError) throw new Error(signError.message);
    res.set("Cache-Control", "no-store");
    res.json({ name: file.original_name, url: data.signedUrl });
  }));

  return router;
}
