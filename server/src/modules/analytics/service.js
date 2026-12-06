import { HttpError, unwrap } from "../../core/errors.js";

const STAGE_ORDER = ["sem_etapa", "awaiting", "mentoring", "adjustments", "approved", "published", "completed"];
const num = (value) => (value === null || value === undefined ? null : Number(value));

// Indicadores do mentor logado, lidos das views materializadas (atualizadas de hora em hora).
// Permissão com o cliente do usuário; as views só são lidas pela chave de serviço, filtrando
// a linha do próprio mentor. Os agregados da plataforma não identificam ninguém.
export async function getMentorIndicators({ db, userDb, user, decisionsLimit }) {
  const me = unwrap(await userDb.from("profiles").select("id,role").eq("id", user.id).maybeSingle());
  if (me?.role !== "mentor") throw new HttpError(403, "Indicadores disponíveis apenas para mentores.");

  const [row, platform, byStage, durations, decisions] = await Promise.all([
    db.from("analytics_mentor_indicators").select("*").eq("mentor_id", user.id).maybeSingle().then(unwrap),
    db.from("analytics_platform").select("*").eq("id", 1).maybeSingle().then(unwrap),
    db.from("analytics_projects_by_stage").select("stage,total,refreshed_at").then(unwrap),
    db.from("analytics_stage_durations").select("from_stage,to_stage,samples,avg_seconds,refreshed_at").then(unwrap),
    decisionsLimit ? loadDecisions(userDb, user.id, decisionsLimit) : [],
  ]);

  return {
    source: "materialized",
    refreshedAt: platform?.refreshed_at ?? row?.refreshed_at ?? null,
    indicators: {
      tracked: row?.tracked ?? 0,
      activeMentorships: row?.active_mentorships ?? 0,
      openMentorships: row?.open_mentorships ?? 0,
      evaluations: row?.evaluations ?? 0,
      published: row?.published ?? 0,
      approvals: row?.approvals ?? 0,
      adjustmentsRequested: row?.adjustments_requested ?? 0,
      approvalRate: num(row?.approval_rate),
      pendingRequests: row?.pending_requests ?? 0,
      answeredRequests: row?.answered_requests ?? 0,
      avgResponseMs: num(row?.avg_response_ms),
    },
    platform: {
      totalProjects: platform?.total_projects ?? 0,
      totalMentors: platform?.total_mentors ?? 0,
      activeMentorships: platform?.active_mentorships ?? 0,
      avgActivePerMentor: num(platform?.avg_active_per_mentor),
      approvalRate: num(platform?.approval_rate),
    },
    projectsByStage: [...byStage]
      .sort((a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage))
      .map((r) => ({ stage: r.stage, total: r.total })),
    stageDurations: durations
      .map((r) => ({ from: r.from_stage, to: r.to_stage, samples: r.samples, avgSeconds: num(r.avg_seconds) }))
      .sort((a, b) => STAGE_ORDER.indexOf(a.to) - STAGE_ORDER.indexOf(b.to) || b.samples - a.samples),
    decisions,
  };
}

// Histórico recente de decisões (lista, não agregado): lido ao vivo com o token do mentor.
async function loadDecisions(userDb, mentorId, limit) {
  const rows = unwrap(await userDb.from("project_history_feed").select("id,project_id,occurred_at,to_stage")
    .eq("author_id", mentorId).eq("kind", "decision").order("occurred_at", { ascending: false }).limit(limit));
  const ids = [...new Set(rows.map((r) => r.project_id))];
  const projects = ids.length ? unwrap(await userDb.from("project_feed").select("id,title,author_name").in("id", ids)) : [];
  const byId = new Map(projects.map((p) => [p.id, p]));
  return rows.map((r) => ({
    id: r.id, projectId: r.project_id, at: r.occurred_at, to: r.to_stage,
    title: byId.get(r.project_id)?.title || "Projeto", student: byId.get(r.project_id)?.author_name || "",
  }));
}

export async function refreshAnalytics(db) {
  return unwrap(await db.rpc("refresh_analytics"));
}
