import { unwrap } from "../../core/errors.js";
import { buildMeetingIcs } from "./ics.js";

// Carrega a reunião com o cliente do usuário: a RLS (can_read_project_meetings)
// decide se ele pode ver. Sem permissão, a reunião simplesmente não aparece.
export async function loadMeetingForUser(userDb, meetingId) {
  const meeting = unwrap(await userDb.from("project_meetings")
    .select("id,project_id,organizer_id,starts_at,note,status,join_url").eq("id", meetingId).maybeSingle());
  if (!meeting) return null;
  const project = unwrap(await userDb.from("project_feed").select("id,title").eq("id", meeting.project_id).maybeSingle());
  return { ...meeting, projectTitle: project?.title || "Projeto" };
}

export function meetingIcs(meeting, appUrl) {
  return buildMeetingIcs({
    id: meeting.id,
    startsAt: meeting.starts_at,
    projectTitle: meeting.projectTitle,
    note: meeting.note,
    joinUrl: meeting.join_url,
    appUrl: `${appUrl}/publicacao/${meeting.project_id}`,
  });
}
