import { createFakeDb } from "./fake-db.js";

// Linhas das views materializadas da Fase 3B para os testes.
export const MENTOR = "33333333-3333-4333-8333-333333333333";
export const OTHER_MENTOR = "44444444-4444-4444-8444-444444444444";
export const AT = "2026-12-05T10:00:00Z";

export function analyticsDb() {
  return createFakeDb({
    analytics_mentor_indicators: [
      { mentor_id: MENTOR, tracked: 4, active_mentorships: 2, open_mentorships: 3, evaluations: 5, published: 1, approvals: 3, adjustments_requested: 2, approval_rate: "0.6000", pending_requests: 1, answered_requests: 4, avg_response_ms: "7200000", refreshed_at: AT },
      { mentor_id: OTHER_MENTOR, tracked: 99, active_mentorships: 9, open_mentorships: 9, evaluations: 9, published: 9, approvals: 9, adjustments_requested: 0, approval_rate: "1.0000", pending_requests: 9, answered_requests: 9, avg_response_ms: "1", refreshed_at: AT },
    ],
    analytics_platform: [{ id: 1, total_projects: 40, total_mentors: 8, active_mentorships: 12, avg_active_per_mentor: "1.50", approval_rate: "0.7500", refreshed_at: AT }],
    analytics_projects_by_stage: [{ stage: "approved", total: 5 }, { stage: "awaiting", total: 10 }, { stage: "sem_etapa", total: 2 }],
    analytics_stage_durations: [{ from_stage: "mentoring", to_stage: "approved", samples: 3, avg_seconds: "86400" }, { from_stage: "inicio", to_stage: "awaiting", samples: 10, avg_seconds: "60" }],
  });
}
