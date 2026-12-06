import { Router } from "express";
import { asyncRoute, validate } from "../../core/errors.js";
import { admin, forUser } from "../../core/supabase.js";
import { config } from "../../core/config.js";
import { suggestionParams, suggestionQuery } from "./schemas.js";
import { getMentorSuggestions } from "./service.js";

// Rotas do matching, montadas em /api/v1 (o gateway aplica login e limites).
export function matchingRouter({ db = admin, userDbFor = forUser, model = config.aiEmbeddingModel, maxActive = config.matchingMaxActive } = {}) {
  const router = Router();

  // GET /api/v1/projects/:id/mentor-suggestions?limit=5
  router.get("/projects/:id/mentor-suggestions", validate({ params: suggestionParams, query: suggestionQuery }), asyncRoute(async (req, res) => {
    const result = await getMentorSuggestions({
      db, userDb: userDbFor(req.user.token), user: req.user,
      projectId: req.valid.params.id, limit: req.valid.query.limit, model, maxActive,
    });
    res.set("Cache-Control", "private, no-store");
    res.json(result);
  }));

  return router;
}
