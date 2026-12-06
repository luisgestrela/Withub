import { unwrap } from "../../core/errors.js";

// Decide, para cada evento, quem recebe o aviso fora do site, de que tipo e com qual template.
// As notificações dentro do site já são criadas pelas RPCs; aqui só o lembrete de reunião
// (que nenhuma RPC cria) também vai para a lista do site (campo inApp).

async function projectInfo(db, projectId) {
  return unwrap(await db.from("projects").select("id,title,owner_id").eq("id", projectId).maybeSingle());
}

async function nameOf(db, userId) {
  if (!userId) return "Alguém";
  const row = unwrap(await db.from("profiles").select("full_name").eq("id", userId).maybeSingle());
  return row?.full_name || "Alguém";
}

async function activeMentors(db, projectId) {
  const rows = unwrap(await db.from("mentorships").select("mentor_id").eq("project_id", projectId).in("status", ["accepted", "active"]));
  return [...new Set(rows.map((r) => r.mentor_id))];
}

async function meetingInfo(db, meetingId) {
  return unwrap(await db.from("project_meetings").select("id,project_id,organizer_id,starts_at,note,status,join_url").eq("id", meetingId).maybeSingle());
}

const studentPath = (projectId) => `/publicacao/${projectId}`;
const mentorPath = (projectId) => `/mentor/projetos/${projectId}`;

// Devolve uma lista de { userId, kind, template, data, path, summary, ics?, inApp? }.
export async function planRecipients(db, event) {
  const { type, payload, projectId } = event;
  if (!projectId && type !== "digest.weekly") return [];
  const project = projectId ? await projectInfo(db, projectId) : null;
  if (projectId && !project) return [];

  switch (type) {
    case "mentorship.requested": {
      const toMentor = payload.initiator === "student";
      const fromName = await nameOf(db, toMentor ? project.owner_id : payload.mentorId);
      return [{
        userId: toMentor ? payload.mentorId : project.owner_id,
        kind: "mentorship", template: "mentorship_requested",
        path: toMentor ? mentorPath(project.id) : studentPath(project.id),
        data: { projectTitle: project.title, fromName, toMentor },
        summary: toMentor ? `${fromName} pediu sua mentoria em "${project.title}".` : `${fromName} ofereceu mentoria em "${project.title}".`,
      }];
    }
    case "mentorship.accepted": {
      // Quem pediu recebe o aviso de que o outro lado aceitou.
      const toStudent = payload.initiator === "student";
      const fromName = await nameOf(db, toStudent ? payload.mentorId : project.owner_id);
      return [{
        userId: toStudent ? project.owner_id : payload.mentorId,
        kind: "mentorship", template: "mentorship_accepted",
        path: toStudent ? studentPath(project.id) : mentorPath(project.id),
        data: { projectTitle: project.title, fromName },
        summary: `${fromName} aceitou a mentoria de "${project.title}".`,
      }];
    }
    case "feedback.sent": {
      const fromName = await nameOf(db, payload.mentorId);
      return [{
        userId: project.owner_id, kind: "feedback", template: "feedback_received", path: studentPath(project.id),
        data: { projectTitle: project.title, fromName }, summary: `${fromName} enviou um feedback em "${project.title}".`,
      }];
    }
    case "project.evaluated": {
      const fromName = await nameOf(db, payload.mentorId);
      const approved = payload.toStage === "approved";
      return [{
        userId: project.owner_id, kind: "evaluation", template: "project_evaluated", path: studentPath(project.id),
        data: { projectTitle: project.title, fromName, approved },
        summary: approved ? `"${project.title}" foi aprovado.` : `Ajustes pedidos em "${project.title}".`,
      }];
    }
    case "meeting.scheduled":
    case "meeting.reminder": {
      const meeting = await meetingInfo(db, payload.meetingId);
      if (!meeting || meeting.status !== "scheduled") return [];
      const mentors = await activeMentors(db, project.id);
      const isReminder = type === "meeting.reminder";
      const people = [project.owner_id, ...mentors].filter((id, i, all) => all.indexOf(id) === i)
        .filter((id) => isReminder || id !== meeting.organizer_id);
      const fromName = await nameOf(db, meeting.organizer_id);
      return people.map((userId) => ({
        userId, kind: "meeting",
        template: isReminder ? "meeting_reminder" : "meeting_scheduled",
        path: userId === project.owner_id ? studentPath(project.id) : mentorPath(project.id),
        data: { projectTitle: project.title, fromName, startsAt: meeting.starts_at, joinUrl: meeting.join_url, window: payload.window },
        meeting: { ...meeting, projectTitle: project.title },
        summary: isReminder
          ? `Lembrete: mentoria de "${project.title}" ${payload.window === "1h" ? "em 1 hora" : "amanhã"}.`
          : `${fromName} agendou uma reunião sobre "${project.title}".`,
        inApp: isReminder ? {
          dedupeKey: `rem:${meeting.id}:${payload.window}`,
          body: payload.window === "1h" ? `Sua mentoria de "${project.title}" começa em 1 hora.` : `Lembrete: mentoria de "${project.title}" amanhã.`,
        } : null,
      }));
    }
    default:
      return [];
  }
}
