import { HttpError, unwrap } from "../../core/errors.js";
import { contentHash, mentorEmbeddingText, projectEmbeddingText, suggestionReason } from "./text.js";

async function projectTags(db, projectId) {
  const rows = unwrap(await db.from("project_tags").select("label,sort_order").eq("project_id", projectId).order("sort_order"));
  return rows.map((r) => r.label);
}

// Gera (ou mantém) o embedding de uma entidade. Idempotente: se o texto não mudou
// desde o último vetor, nada é chamado na IA.
export async function upsertEmbedding(db, embedder, { entityType, entityId, text }) {
  const hash = contentHash(text);
  const current = unwrap(await db.from("embeddings").select("content_hash")
    .eq("entity_type", entityType).eq("entity_id", entityId).eq("model", embedder.model).maybeSingle());
  if (current?.content_hash === hash) return "unchanged";
  const { vectors } = await embedder.embed([text]);
  unwrap(await db.from("embeddings").upsert({
    entity_type: entityType, entity_id: entityId, model: embedder.model,
    vector: JSON.stringify(vectors[0]), content_hash: hash, updated_at: new Date().toISOString(),
  }, { onConflict: "entity_type,entity_id,model" }));
  return "updated";
}

export async function embedProject(db, embedder, projectId) {
  const project = unwrap(await db.from("projects").select("id,title,description,category,deleted_at").eq("id", projectId).maybeSingle());
  if (!project || project.deleted_at) return "skipped";
  const tags = await projectTags(db, projectId);
  return upsertEmbedding(db, embedder, { entityType: "project", entityId: projectId, text: projectEmbeddingText({ ...project, tags }) });
}

export async function embedMentor(db, embedder, mentorId) {
  const [profile, mentor] = await Promise.all([
    db.from("profiles").select("id,role").eq("id", mentorId).maybeSingle().then(unwrap),
    db.from("mentor_profiles").select("user_id,position,specialties,bio,steam_areas").eq("user_id", mentorId).maybeSingle().then(unwrap),
  ]);
  if (!profile || profile.role !== "mentor" || !mentor) return "skipped";
  return upsertEmbedding(db, embedder, { entityType: "mentor", entityId: mentorId, text: mentorEmbeddingText(mentor) });
}

// Sugestões de mentores para um projeto.
// Permissão (com o cliente do usuário, respeitando a RLS): o projeto precisa ser visível
// para quem pede, e quem pede precisa ser o dono ou um mentor. Só depois o cliente
// administrativo roda a busca vetorial.
export async function getMentorSuggestions({ db, userDb, user, projectId, limit, model, maxActive }) {
  const [project, me] = await Promise.all([
    userDb.from("projects").select("id,owner_id,category,seeking_mentor").eq("id", projectId).maybeSingle().then(unwrap),
    userDb.from("profiles").select("id,role").eq("id", user.id).maybeSingle().then(unwrap),
  ]);
  if (!project) throw new HttpError(404, "Projeto não encontrado.");
  if (project.owner_id !== user.id && me?.role !== "mentor") {
    throw new HttpError(403, "Só o responsável pelo projeto e mentores podem ver as sugestões.");
  }

  const ready = unwrap(await db.from("embeddings").select("entity_id")
    .eq("entity_type", "project").eq("entity_id", projectId).eq("model", model).maybeSingle());
  if (!ready) return { status: "processing", items: [] };

  const [rows, tags] = await Promise.all([
    db.rpc("match_mentors", { p_project_id: projectId, p_model: model, p_limit: limit, p_max_active: maxActive }).then(unwrap),
    projectTags(db, projectId),
  ]);
  const items = (rows || []).map((row) => ({
    mentorId: row.mentor_id,
    name: row.full_name,
    position: row.mentor_position,
    institution: row.institution,
    specialties: row.specialties || [],
    steamAreas: row.steam_areas || [],
    similarity: Number(Number(row.similarity).toFixed(4)),
    activeMentorships: row.active_count,
    reason: suggestionReason({ tags, category: project.category }, { specialties: row.specialties || [], steamAreas: row.steam_areas || [] }),
  }));
  return { status: "ready", items };
}
