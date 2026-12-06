import { admin } from "../../core/supabase.js";
import { refreshAnalytics } from "./service.js";

// Job de hora em hora (pg_cron → evento analytics.refresh). Refazer o refresh é inofensivo.
export function analyticsHandlers({ db = admin } = {}) {
  return {
    "analytics.refresh": async (_event, { log }) => {
      const at = await refreshAnalytics(db);
      log.info({ refreshedAt: at }, "indicadores atualizados");
      return "refreshed";
    },
  };
}
