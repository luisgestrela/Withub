import { admin } from "../../core/supabase.js";
import { createEmbedder, PermanentAiError } from "../../core/ai/provider.js";
import { embedMentor, embedProject } from "./service.js";

// Gera embeddings quando projetos e mentores são criados ou alterados.
// Sem AI_EMBEDDING_API_KEY o matching fica desligado (evento só registrado, sem DLQ).
export function matchingHandlers({ db = admin, embedder } = {}) {
  let ai = embedder;
  const run = async (fn, id, log) => {
    ai ||= createEmbedder();
    try {
      return await fn(db, ai, id);
    } catch (err) {
      if (err instanceof PermanentAiError) { log.warn({ err: err.message }, "embedding não gerado"); return "skipped"; }
      throw err;
    }
  };
  return {
    "project.created": (event, { log }) => run(embedProject, event.projectId, log),
    "project.updated": (event, { log }) => run(embedProject, event.projectId, log),
    "mentor.updated": (event, { log }) => run(embedMentor, event.payload.mentorId, log),
  };
}
