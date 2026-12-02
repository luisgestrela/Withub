import { z } from "zod";

// Contrato único dos eventos da fila withub_events.
// Formato: { id, type, version, occurredAt, actorId, projectId?, payload }
export const EVENT_TYPES = [
  "project.created",
  "project.published",
  "project.evaluated",
  "mentorship.requested",
  "mentorship.accepted",
  "mentorship.ended",
  "feedback.sent",
  "meeting.scheduled",
  "comment.created",
  "message.sent",
];

const id = z.string().min(1);
const uuid = z.uuid();
const optionalUuid = uuid.nullable().optional();

// Payload de cada tipo (só identificadores e estados, gerados pelas triggers
// em supabase/migrations/20261202000300_event_triggers.sql).
export const payloadSchemas = {
  "project.created": z.object({ ownerId: uuid, category: z.string(), visibility: z.string() }),
  "project.published": z.object({ ownerId: uuid, category: z.string(), publishedAt: z.string() }),
  "project.evaluated": z.object({ historyId: uuid, mentorId: optionalUuid, fromStage: z.string().nullable(), toStage: z.string().nullable() }),
  "mentorship.requested": z.object({ mentorshipId: uuid, mentorId: uuid, initiator: z.string() }),
  "mentorship.accepted": z.object({ mentorshipId: uuid, mentorId: uuid, initiator: z.string() }),
  "mentorship.ended": z.object({ mentorshipId: uuid, mentorId: uuid, initiator: z.string(), endedBy: optionalUuid }),
  "feedback.sent": z.object({ historyId: uuid, mentorId: optionalUuid }),
  "meeting.scheduled": z.object({ meetingId: uuid, organizerId: optionalUuid, startsAt: z.string() }),
  "comment.created": z.object({ commentId: uuid, authorId: uuid }),
  "message.sent": z.object({ messageId: uuid, conversationId: uuid, senderId: optionalUuid, kind: z.string() }),
};

export const eventSchema = z.object({
  id: uuid,
  type: z.enum(EVENT_TYPES),
  version: z.number().int().positive(),
  occurredAt: z.string(),
  actorId: optionalUuid,
  projectId: id.nullable().optional(),
  payload: z.record(z.string(), z.unknown()),
}).superRefine((event, ctx) => {
  const result = payloadSchemas[event.type].safeParse(event.payload);
  if (!result.success) ctx.addIssue({ code: "custom", path: ["payload"], message: `Payload inválido para ${event.type}.` });
});

export const parseEvent = (raw) => eventSchema.parse(raw);
