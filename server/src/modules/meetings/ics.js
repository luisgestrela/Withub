import { createEvent } from "ics";

export const MEETING_DURATION_MINUTES = 60;
export const jitsiUrl = (meetingId) => `https://meet.jit.si/withub-${meetingId}`;

// Gera o convite .ics de uma reunião de mentoria (horário em UTC, duração de 1 h).
export function buildMeetingIcs({ id, startsAt, projectTitle, note = "", joinUrl, organizerName = "WitHub", appUrl = "" }) {
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) throw new Error("Data da reunião inválida.");
  const url = joinUrl || jitsiUrl(id);
  const description = [note && `Pauta: ${note}`, `Sala: ${url}`, appUrl && `Projeto no WitHub: ${appUrl}`].filter(Boolean).join("\n");
  const { error, value } = createEvent({
    uid: `${id}@withub`,
    title: `Mentoria WitHub: ${projectTitle}`,
    description,
    location: url,
    url,
    start: start.getTime(),
    startInputType: "utc",
    startOutputType: "utc",
    duration: { minutes: MEETING_DURATION_MINUTES },
    organizer: { name: organizerName },
    status: "CONFIRMED",
    productId: "withub/meetings",
  });
  if (error) throw error;
  return value;
}
