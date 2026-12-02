import { admin } from "../../core/supabase.js";
import { issueCredential } from "./service.js";

// Emite a credencial quando o projeto passa a "approved" ou é publicado.
export function credentialHandlers({ db = admin, key } = {}) {
  return {
    "project.evaluated": async (event, { log }) => {
      if (event.payload.toStage !== "approved") return "skipped";
      return issueCredential(db, event.projectId, log, { key });
    },
    "project.published": (event, { log }) => issueCredential(db, event.projectId, log, { key }),
  };
}
