import { admin } from "../../core/supabase.js";
import { createEmailSender, createPushSender } from "./channels.js";
import { deliverEvent, sendWeeklyDigest } from "./service.js";

// Handlers do worker para o módulo de notificações.
export function notificationHandlers({ db = admin, email = createEmailSender(), push = createPushSender() } = {}) {
  const deliver = (event, { log }) => deliverEvent(event, { db, email, push, log });
  return {
    "mentorship.requested": deliver,
    "mentorship.accepted": deliver,
    "feedback.sent": deliver,
    "project.evaluated": deliver,
    "meeting.scheduled": deliver,
    "meeting.reminder": deliver,
    "digest.weekly": (event, { log }) => sendWeeklyDigest(event, { db, email, log }),
  };
}
