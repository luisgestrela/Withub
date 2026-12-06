import { admin } from "../../core/supabase.js";
import { config } from "../../core/config.js";
import { createAiProvider } from "../../core/ai/provider.js";
import { moderateEntity } from "./service.js";

// Classificação no worker. Cada handler só age sobre conteúdo ainda "pending".
export function moderationHandlers({ db = admin, provider, model = config.aiModerationModel } = {}) {
  let ai = provider;
  const run = (entityType, entityId, { log, lastAttempt }) => {
    ai ||= createAiProvider();
    return moderateEntity({ db, provider: ai, model, entityType, entityId, log, lastAttempt });
  };
  return {
    "comment.created": (event, ctx) => run("comment", event.payload.commentId, ctx),
    // Mensagens diretas e figurinhas já nascem aprovadas; o serviço ignora o que não está pendente.
    "message.sent": (event, ctx) => (event.payload.kind === "text" ? run("message", event.payload.messageId, ctx) : "skipped"),
    "project.published": (event, ctx) => run("project", event.projectId, ctx),
    "project.updated": (event, ctx) => {
      const textChanged = event.payload.fields.some((f) => f === "title" || f === "description");
      return event.payload.visibility === "public" && textChanged ? run("project", event.projectId, ctx) : "skipped";
    },
  };
}
