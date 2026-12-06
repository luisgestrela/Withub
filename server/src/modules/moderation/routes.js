import { Router } from "express";
import { asyncRoute, HttpError, validate } from "../../core/errors.js";
import { forUser } from "../../core/supabase.js";
import { decisionBody, itemParams, queueQuery, reportBody } from "./schemas.js";
import { decideItem, isAdmin, listQueue, reportContent } from "./service.js";

// Rotas da moderação, montadas em /api/v1 (o gateway já validou o JWT).
// Tudo roda com o cliente do usuário: a RLS e as RPCs checam is_admin() de novo.
export function moderationRouter({ userDbFor = forUser } = {}) {
  const router = Router();
  const userDb = (req) => (req.userDb ||= userDbFor(req.user.token));

  const requireAdmin = asyncRoute(async (req, _res, next) => {
    if (!(await isAdmin(userDb(req)))) throw new HttpError(403, "Área restrita a administradores.");
    next();
  });

  router.get("/moderation/me", asyncRoute(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json({ isAdmin: await isAdmin(userDb(req)) });
  }));

  // Denúncia de comentário ou projeto (qualquer usuário logado que consiga ver o conteúdo).
  router.post("/moderation/reports", validate({ body: reportBody }), asyncRoute(async (req, res) => {
    res.status(201).json(await reportContent({ userDb: userDb(req), ...req.valid.body }));
  }));

  router.get("/moderation/queue", requireAdmin, validate({ query: queueQuery }), asyncRoute(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json(await listQueue({ userDb: userDb(req), ...req.valid.query }));
  }));

  router.post("/moderation/queue/:id/decision", requireAdmin, validate({ params: itemParams, body: decisionBody }), asyncRoute(async (req, res) => {
    res.json(await decideItem({ userDb: userDb(req), itemId: req.valid.params.id, decision: req.valid.body.decision }));
  }));

  return router;
}
