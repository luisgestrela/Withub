import { randomUUID } from "node:crypto";
import pino from "pino";
import { config } from "./config.js";

// Logs estruturados em JSON (um objeto por linha), lidos direto pelo painel do Render.
export const logger = pino({
  level: config.logLevel,
  base: { service: "withub-api", release: config.release },
  redact: ["req.headers.authorization", "headers.authorization", "token"],
});

const REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;

// Garante um x-request-id em toda requisição (aceita o do cliente se for válido),
// devolve no header da resposta e grava um log por requisição ao terminar.
export function requestContext(req, res, next) {
  const incoming = req.get("x-request-id");
  req.id = incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.set("x-request-id", req.id);
  req.log = logger.child({ requestId: req.id });
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
    req.log[level]({
      method: req.method,
      route: req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10,
      userId: req.user?.id,
    }, "requisição");
  });
  next();
}
