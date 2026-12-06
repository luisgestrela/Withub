import { Router } from "express";
import { asyncRoute, validate } from "../../core/errors.js";
import { admin, forUser } from "../../core/supabase.js";
import { indicatorsQuery } from "./schemas.js";
import { getMentorIndicators } from "./service.js";

// Rotas de indicadores, montadas em /api/v1 (o gateway aplica login e limites).
export function analyticsRouter({ db = admin, userDbFor = forUser } = {}) {
  const router = Router();

  // GET /api/v1/analytics/mentor-indicators?decisions=20
  router.get("/analytics/mentor-indicators", validate({ query: indicatorsQuery }), asyncRoute(async (req, res) => {
    res.set("Cache-Control", "private, max-age=60");
    res.json(await getMentorIndicators({
      db, userDb: userDbFor(req.user.token), user: req.user, decisionsLimit: req.valid.query.decisions,
    }));
  }));

  return router;
}
