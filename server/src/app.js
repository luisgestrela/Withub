import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import rateLimit from "express-rate-limit";
import { config } from "./core/config.js";
import { requireAuth } from "./core/auth.js";
import { requestContext } from "./core/logger.js";
import { errorHandler, notFoundHandler, asyncRoute } from "./core/errors.js";
import { admin } from "./core/supabase.js";
import { cache } from "./core/cache.js";
import { createQueue } from "./core/queue.js";
import { feedRouter } from "./modules/feed/routes.js";
import { legacyRouter } from "./modules/legacy/routes.js";
import { searchRouter } from "./modules/search/routes.js";
import { notificationsRouter } from "./modules/notifications/routes.js";
import { meetingsRouter } from "./modules/meetings/routes.js";
import { credentialsRouter, jwksRouter } from "./modules/credentials/routes.js";
import { portfolioRouter } from "./modules/portfolio/routes.js";
import { portfolioPublicRouter, shareRouter } from "./modules/portfolio/public-routes.js";
import { matchingRouter } from "./modules/matching/routes.js";
import { moderationRouter } from "./modules/moderation/routes.js";
import { analyticsRouter } from "./modules/analytics/routes.js";

const tooMany = { error: "Muitas requisições. Tente de novo em instantes." };

// Checagens do GET /health: banco, fila e cache. Cada uma devolve true/false.
async function runHealthChecks({ db, queue, store }) {
  const check = async (fn) => { try { return Boolean(await fn()); } catch { return false; } };
  const [database, eventQueue, cacheOk] = await Promise.all([
    check(async () => { const { error } = await db.from("profiles").select("id", { head: true, count: "estimated" }).limit(1); return !error; }),
    check(async () => (await queue.health()).length >= 1),
    check(() => store.ping()),
  ]);
  return { database, queue: eventQueue, cache: cacheOk };
}

// Monta o gateway: segurança, CORS, request id, limites, módulos e tratamento de erros.
export function createApp({ db = admin, queue = createQueue(), store = cache, modules = {} } = {}) {
  const app = express();
  app.set("trust proxy", 1); // Render fica atrás de um proxy
  app.disable("x-powered-by");
  app.use(requestContext);
  app.use(helmet());
  app.use(compression());
  app.use(cors({
    origin(origin, cb) {
      // Sem Origin = chamadas servidor-a-servidor / health check do Render.
      if (!origin || config.allowedOrigins.includes(origin)) return cb(null, true);
      cb(null, false);
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id"],
    maxAge: 86400,
  }));
  // Limite por IP para tudo, menos as checagens de saúde do Render.
  app.use(rateLimit({
    windowMs: 60_000, limit: config.rateLimitIp, standardHeaders: "draft-7", legacyHeaders: false,
    skip: (req) => req.path.startsWith("/health"), message: tooMany,
  }));
  app.use(express.json({ limit: "100kb" }));

  // Limite por usuário autenticado, aplicado depois do login.
  const perUser = rateLimit({
    windowMs: 60_000, limit: config.rateLimitUser, standardHeaders: "draft-7", legacyHeaders: false,
    keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`), message: tooMany,
  });
  const authed = [requireAuth, perUser];

  // Saúde: /health/live é leve (para o Render); /health checa banco, fila e cache.
  app.get("/health/live", (_req, res) => res.json({ ok: true, uptime: process.uptime() }));
  app.get("/health", asyncRoute(async (_req, res) => {
    const checks = await runHealthChecks({ db, queue, store });
    const ok = checks.database && checks.queue;
    res.status(ok ? 200 : 503).json({ ok, uptime: process.uptime(), checks, cache: store.store?.kind, release: config.release });
  }));

  // Rotas públicas (sem login): verificação de credenciais, chave pública e portfólios publicados.
  app.use(modules.jwks || jwksRouter());
  app.use(modules.share || shareRouter());
  app.use("/api/v1", modules.credentials || credentialsRouter(), modules.portfolioPublic || portfolioPublicRouter());

  app.use("/api/v1", authed,
    modules.portfolio || portfolioRouter(),
    modules.feed || feedRouter(),
    modules.search || searchRouter(),
    modules.notifications || notificationsRouter(),
    modules.meetings || meetingsRouter(),
    modules.matching || matchingRouter(),
    modules.moderation || moderationRouter(),
    modules.analytics || analyticsRouter());
  app.use("/api", authed, modules.legacy || legacyRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
