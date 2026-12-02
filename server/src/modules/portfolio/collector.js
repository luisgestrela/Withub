import { createHash } from "node:crypto";
import { unwrap } from "../../core/errors.js";

// Coleta as fontes do portfólio com o token do próprio estudante (RLS).
// Nunca usa notas privadas de mentor (visibility = 'mentors') nem arquivos restritos.
// Não inclui e-mail nem ids de autenticação; de outros estudantes, só o nome dos coautores.
const HISTORY_KINDS = ["feedback", "decision", "publish"];
const clip = (text, max) => (text && text.length > max ? `${text.slice(0, max)}…` : text || "");

export async function collectSources(userDb, userId) {
  const sources = [];
  const add = (type, ref, snapshot) => sources.push({ source_type: type, source_ref: String(ref), snapshot });

  const profile = unwrap(await userDb.from("profiles").select("full_name,role,institution,course").eq("id", userId).maybeSingle());
  if (!profile) throw new Error("Perfil não encontrado.");
  add("profile", "perfil", { nome: profile.full_name, instituicao: profile.institution || null, curso: profile.course || null });

  // Projetos em que é dono ou contribuidor.
  const [owned, contributions] = await Promise.all([
    userDb.from("project_feed").select("id").eq("owner_id", userId).limit(100).then(unwrap),
    userDb.from("project_contributors").select("project_id,contribution").eq("profile_id", userId).limit(100).then(unwrap),
  ]);
  const ids = [...new Set([...owned.map((p) => p.id), ...contributions.map((c) => c.project_id)])];
  if (!ids.length) return sources;

  const [projects, coauthors, tags, licenses, mentorships, team, meetings, history] = await Promise.all([
    userDb.from("project_feed").select("id,owner_id,author_name,title,description,category,visibility,stage,institution,created_at,published_at").in("id", ids).then(unwrap),
    userDb.from("project_contributors").select("project_id,profile_id,display_name").in("project_id", ids).limit(500).then(unwrap),
    userDb.from("project_tags").select("project_id,tag_type,label,sort_order").in("project_id", ids).order("sort_order").limit(1000).then(unwrap),
    userDb.from("project_licenses").select("project_id,code,status,issued_at,license_type").in("project_id", ids).then(unwrap),
    userDb.from("mentorships").select("project_id,mentor_id,status,started_at,ended_at").in("project_id", ids).in("status", ["accepted", "active", "ended"]).then(unwrap),
    userDb.from("project_team").select("project_id,mentor_id,mentor_name").in("project_id", ids).then(unwrap),
    userDb.from("project_meetings").select("project_id,status").in("project_id", ids).limit(1000).then(unwrap),
    userDb.from("project_history_feed").select("id,project_id,author_name,kind,occurred_at,summary,body,visibility,to_stage")
      .in("project_id", ids).eq("visibility", "shared").in("kind", HISTORY_KINDS).order("occurred_at").limit(500).then(unwrap),
  ]);

  for (const p of projects) {
    const others = coauthors.filter((c) => c.project_id === p.id && c.profile_id !== userId).map((c) => c.display_name);
    add("project", p.id, {
      titulo: p.title, descricao: clip(p.description, 3000), area: p.category, etapa: p.stage, visibilidade: p.visibility,
      instituicao: p.institution || null, criadoEm: p.created_at, publicadoEm: p.published_at,
      papelNoProjeto: p.owner_id === userId ? "responsável" : "contribuidor",
      coautores: [...new Set(p.owner_id === userId ? others : [p.author_name, ...others].filter(Boolean))],
    });
    const contribution = contributions.find((c) => c.project_id === p.id);
    if (contribution?.contribution) add("contribution", p.id, { projeto: p.title, contribution: contribution.contribution });
    for (const type of ["skill", "knowledge", "technology"]) {
      const labels = [...new Set(tags.filter((t) => t.project_id === p.id && t.tag_type === type).map((t) => t.label))];
      if (labels.length) add("tag", `${p.id}:${type}`, { projeto: p.title, tipo: type, rotulos: labels });
    }
    const license = licenses.find((l) => l.project_id === p.id);
    if (license) add("license", p.id, { projeto: p.title, codigo: license.code, status: license.status, emitidaEm: license.issued_at, tipo: license.license_type });
    const meetingsCount = meetings.filter((m) => m.project_id === p.id && m.status !== "cancelled").length;
    for (const m of mentorships.filter((x) => x.project_id === p.id)) {
      const mentorName = team.find((t) => t.project_id === p.id && t.mentor_id === m.mentor_id)?.mentor_name || "Mentor";
      add("mentorship", `${p.id}:${m.mentor_id}`, { projeto: p.title, mentor: mentorName, status: m.status, inicio: m.started_at, fim: m.ended_at, reunioes: meetingsCount });
    }
    for (const h of history.filter((x) => x.project_id === p.id && x.visibility === "shared")) {
      add("feedback", h.id, { projetoId: p.id, projeto: p.title, tipo: h.kind, autor: h.author_name, em: h.occurred_at, resumo: h.summary, texto: clip(h.body, 1500), etapaFinal: h.to_stage });
    }
  }
  return sources;
}

// Hash das fontes (conteúdo, não ids): mesma entrada → mesmo hash → não chama o LLM de novo.
export function inputHash(sources, { model, promptVersion }) {
  const normalized = sources
    .map((s) => ({ t: s.source_type, r: s.source_ref, s: s.snapshot }))
    .sort((a, b) => `${a.t}:${a.r}`.localeCompare(`${b.t}:${b.r}`));
  return createHash("sha256").update(JSON.stringify({ model, promptVersion, sources: normalized })).digest("hex");
}
