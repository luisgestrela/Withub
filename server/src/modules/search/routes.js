import { Router } from "express";
import { asyncRoute, validate } from "../../core/errors.js";
import { forUser } from "../../core/supabase.js";
import { searchQuerySchema } from "./schemas.js";
import { createSearchProvider } from "./provider.js";
import { searchMentors, searchProjects } from "./service.js";

// GET /api/v1/search?q=&category=&type=project|mentor&cursor=&limit=
export function searchRouter({ provider = createSearchProvider(), userDbFor = forUser } = {}) {
  const router = Router();
  router.get("/search", validate({ query: searchQuerySchema }), asyncRoute(async (req, res) => {
    const query = req.valid.query;
    const userDb = userDbFor(req.user.token);
    const result = query.type === "mentor"
      ? await searchMentors({ provider, userDb, query })
      : await searchProjects({ provider, userDb, query });
    res.set("Cache-Control", "private, no-store");
    res.json({ type: query.type, ...result });
  }));
  return router;
}
