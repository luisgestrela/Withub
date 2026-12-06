import { createHash } from "node:crypto";
import { HttpError, unwrap } from "../../core/errors.js";
import { PermanentAiError } from "../../core/ai/provider.js";
import { classify } from "./classifier.js";
import { encodeCursor } from "./schemas.js";

const md5 = (text) => createHash("md5").update(text, "utf8").digest("hex");

// Mesma fórmula do SQL em apply_moderation_result: md5(title || E'\n' || description).
export const projectContentMd5 = (project) => md5(`${project.title}\n${project.description}`);

// Lê o conteúdo a classificar. Só "pending" é classificado.
export async function loadContent(db, entityType, entityId) {
  if (entityType === "comment") {
    const row = unwrap(await db.from("project_comments").select("id,body,moderation_status").eq("id", entityId).maybeSingle());
    return row && { status: row.moderation_status, text: row.body };
  }
  if (entityType === "message") {
    const row = unwrap(await db.from("messages").select("id,kind,body,moderation_status").eq("id", entityId).maybeSingle());
    return row && { status: row.moderation_status, text: row.kind === "text" ? row.body : null };
  }
  if (entityType === "project") {
    const row = unwrap(await db.from("projects").select("id,title,description,visibility,moderation_status,deleted_at").eq("id", entityId).maybeSingle());
    if (!row || row.deleted_at) return null;
    return { status: row.moderation_status, text: `Título: ${row.title}\nDescrição: ${row.description}`, md5: projectContentMd5(row) };
  }
  throw new Error(`Tipo de conteúdo desconhecido: ${entityType}`);
}

const UNSURE = { allowed: false, category: "outro", reason: "O classificador não conseguiu decidir; aguardando revisão humana." };

// Classifica e grava o resultado. Idempotente: conteúdo que já saiu de "pending" é ignorado,
// e a fila aceita um único item aberto do classificador por conteúdo.
// Falha permanente do classificador (recusa, saída inválida, sem chave) → oculto + fila.
// Falha temporária → nova tentativa pelo worker; na última, oculto + fila.
export async function moderateEntity({ db, provider, model, entityType, entityId, log, lastAttempt = false }) {
  const content = await loadContent(db, entityType, entityId);
  if (!content || content.status !== "pending" || !content.text) return "skipped";

  let verdict;
  try {
    verdict = await classify(provider, { entityType, text: content.text, model });
  } catch (err) {
    if (!(err instanceof PermanentAiError) && !lastAttempt) throw err;
    log?.warn({ err: err.message, entityType }, "classificador falhou; conteúdo fica oculto até revisão");
    verdict = UNSURE;
  }
  const outcome = unwrap(await db.rpc("apply_moderation_result", {
    p_entity_type: entityType, p_entity_id: entityId, p_allowed: verdict.allowed,
    p_category: verdict.category, p_reason: verdict.reason, p_content_md5: content.md5 || null,
  }));
  log?.info({ entityType, outcome, category: verdict.category }, "moderação aplicada");
  return outcome;
}

// Converte erros das RPCs (códigos definidos nas migrations) em respostas HTTP.
const RPC_STATUS = { 42501: 403, P0002: 404, 22023: 400, 54000: 429 };
function rpcResult({ data, error }) {
  if (!error) return data;
  const status = RPC_STATUS[error.code];
  if (status) throw new HttpError(status, error.message);
  throw new Error(error.message);
}

export async function isAdmin(userDb) {
  return Boolean(rpcResult(await userDb.rpc("is_admin")));
}

export async function reportContent({ userDb, entityType, entityId, category, reason }) {
  const id = rpcResult(await userDb.rpc("report_content", {
    p_entity_type: entityType, p_entity_id: entityId, p_category: category, p_reason: reason,
  }));
  return { id };
}

// A RPC roda com o token do usuário e checa is_admin() de novo (defesa em profundidade).
export async function listQueue({ userDb, status, cursor, limit }) {
  const rows = rpcResult(await userDb.rpc("list_moderation_queue", {
    p_status: status, p_before_at: cursor?.at ?? null, p_before_id: cursor?.id ?? null, p_limit: limit,
  })) || [];
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? encodeCursor(items[items.length - 1]) : null };
}

export async function decideItem({ userDb, itemId, decision }) {
  rpcResult(await userDb.rpc("review_moderation_item", { p_item_id: itemId, p_decision: decision }));
  return { ok: true };
}
