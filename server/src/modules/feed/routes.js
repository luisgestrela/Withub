import { Router } from "express";
import { asyncRoute, validate } from "../../core/errors.js";
import { admin, forUser } from "../../core/supabase.js";
import { cache } from "../../core/cache.js";
import { config } from "../../core/config.js";
import { feedQuerySchema } from "./schemas.js";
import { getFeedPage } from "./service.js";

// Rotas do módulo Projetos & Feed, montadas em /api/v1 (o gateway aplica login e limites).
export function feedRouter({ db = admin, userDbFor = forUser, store = cache } = {}) {
  const router = Router();

  // GET /api/v1/feed?cursor=<opaco>&limit=20&category=<steam>
  router.get("/feed", validate({ query: feedQuerySchema }), asyncRoute(async (req, res) => {
    const query = req.valid.query;
    const page = await getFeedPage({
      db, userDb: userDbFor(req.user.token), cache: store, ttlMs: config.feedTtlMs, userId: req.user.id, query,
    });
    res.set("Cache-Control", query.fresh === "1" ? "no-store" : "private, max-age=15");
    res.json(page);
  }));

  return router;
}
