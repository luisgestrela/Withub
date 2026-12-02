import { HttpError, unwrap } from "../../core/errors.js";

// Mentor endossa um projeto que ele aprovou. A RLS confere: é mentor, aprovou o projeto
// (decisão "approved") e o projeto é do dono do portfólio (dono ou contribuidor).
export async function createEndorsement({ userDb, user, portfolioId, projectId, note }) {
  const { error } = await userDb.from("portfolio_endorsements").insert({
    portfolio_id: portfolioId, project_id: projectId, mentor_id: user.id, note: note || null,
  });
  if (!error) return { ok: true };
  if (error.code === "23505") throw new HttpError(409, "Você já endossou este projeto neste portfólio.");
  if (error.code === "42501" || /row-level security/i.test(error.message)) {
    throw new HttpError(403, "Só o mentor que aprovou o projeto pode endossá-lo.");
  }
  throw new Error(error.message);
}

// Pedidos de endosso do mentor: projetos que ele aprovou, cujo dono tem portfólio,
// e que ele ainda não endossou. Lido com a chave administrativa depois de confirmar o papel.
export async function listEndorsementRequests({ db, user, limit = 50 }) {
  const me = unwrap(await db.from("profiles").select("role").eq("id", user.id).maybeSingle());
  if (me?.role !== "mentor") throw new HttpError(403, "Só mentores têm pedidos de endosso.");
  const decisions = unwrap(await db.from("project_history").select("project_id").eq("kind", "decision").eq("to_stage", "approved").eq("author_id", user.id).limit(500));
  const projectIds = [...new Set(decisions.map((d) => d.project_id))];
  if (!projectIds.length) return { items: [] };
  const projects = unwrap(await db.from("projects").select("id,title,owner_id,deleted_at").in("id", projectIds)).filter((p) => !p.deleted_at);
  const ownerIds = [...new Set(projects.map((p) => p.owner_id))];
  const [portfolios, owners, done] = await Promise.all([
    db.from("portfolios").select("id,owner_id,slug,published_version_id").in("owner_id", ownerIds).then(unwrap),
    db.from("profiles").select("id,full_name").in("id", ownerIds).then(unwrap),
    db.from("portfolio_endorsements").select("portfolio_id,project_id").eq("mentor_id", user.id).limit(1000).then(unwrap),
  ]);
  const endorsed = new Set(done.map((e) => `${e.portfolio_id}:${e.project_id}`));
  const items = [];
  for (const project of projects) {
    const portfolio = portfolios.find((p) => p.owner_id === project.owner_id);
    if (!portfolio || endorsed.has(`${portfolio.id}:${project.id}`)) continue;
    items.push({
      portfolioId: portfolio.id, projectId: project.id, projectTitle: project.title,
      studentName: owners.find((o) => o.id === project.owner_id)?.full_name || "Estudante",
      published: Boolean(portfolio.published_version_id),
    });
  }
  return { items: items.slice(0, limit) };
}
