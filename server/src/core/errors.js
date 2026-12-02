import { ZodError } from "zod";
import { Sentry } from "./sentry.js";

// Erro com status HTTP e mensagem em português, segura para mostrar ao usuário.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const unwrap = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

export const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Valida req.query / req.body / req.params com um schema Zod e guarda o resultado em req.valid.
export const validate = (schemas) => (req, _res, next) => {
  try {
    req.valid = {};
    for (const [part, schema] of Object.entries(schemas)) req.valid[part] = schema.parse(req[part] ?? {});
    next();
  } catch (error) {
    next(error);
  }
};

const zodMessage = (error) => {
  const issue = error.issues[0];
  const field = issue?.path?.join(".");
  return field ? `Parâmetro inválido: ${field}.` : "Dados inválidos.";
};

export const notFoundHandler = (_req, res) => res.status(404).json({ error: "Rota não encontrada." });

// Tratador final: toda resposta de erro sai como { error: "mensagem em português" }.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) return res.status(400).json({ error: zodMessage(err) });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "JSON inválido." });
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "Requisição grande demais." });
  req.log?.error({ err }, "erro não tratado");
  Sentry.withScope((scope) => {
    scope.setTag("request_id", req.id);
    if (req.user?.id) scope.setUser({ id: req.user.id });
    Sentry.captureException(err);
  });
  res.status(500).json({ error: "Erro interno do servidor." });
}
