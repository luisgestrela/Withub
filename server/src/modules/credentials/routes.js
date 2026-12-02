import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { asyncRoute, HttpError, validate } from "../../core/errors.js";
import { admin } from "../../core/supabase.js";
import { config } from "../../core/config.js";
import { verifyCode } from "./service.js";
import { jwks } from "./keys.js";

const codeParams = z.object({ code: z.string().trim().toUpperCase().regex(/^WH-[0-9]{4}-[0-9A-Z]{6}$/, "Código inválido.") });

// Rotas públicas (sem login). A verificação tem limite mais rígido por IP, contra varredura de códigos.
// A consulta usa a chave administrativa porque devolve só campos públicos escolhidos aqui.
export function credentialsRouter({ db = admin, limit = config.verifyRateLimit } = {}) {
  const router = Router();
  const strict = rateLimit({
    windowMs: 60_000, limit, standardHeaders: "draft-7", legacyHeaders: false,
    message: { error: "Muitas verificações em pouco tempo. Tente de novo em um minuto." },
  });

  router.get("/verify/:code", strict, validate({ params: codeParams }), asyncRoute(async (req, res) => {
    const result = await verifyCode(db, req.valid.params.code);
    if (!result) throw new HttpError(404, "Licença não encontrada.");
    res.set("Cache-Control", "public, max-age=60");
    res.json(result);
  }));
  return router;
}

// GET /.well-known/jwks.json: chave pública para validar as credenciais.
export function jwksRouter() {
  const router = Router();
  router.get("/.well-known/jwks.json", asyncRoute(async (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600");
    res.json(await jwks());
  }));
  return router;
}
