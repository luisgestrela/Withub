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
  // Fase 2
  "media.image_uploaded",
  "media.file_uploaded",
  "media.avatar_uploaded",
  "media.cleanup",
  "meeting.reminder",
  "digest.weekly",
  // Fase 3A
  "portfolio.generate.requested",
  // Fase 3B
  "project.updated",
  "mentor.updated",
  "analytics.refresh",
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
  // Fase 2 (migrations 20261203000400, 20261203000500 e 20261203000600)
  "media.image_uploaded": z.object({ imageId: uuid, storagePath: z.string().min(1) }),
  "media.file_uploaded": z.object({ fileId: uuid, storagePath: z.string().min(1) }),
  "media.avatar_uploaded": z.object({ userId: uuid, storagePath: z.string().min(1) }),
  "media.cleanup": z.object({}).passthrough(),
  "meeting.reminder": z.object({ meetingId: uuid, window: z.enum(["24h", "1h"]), startsAt: z.string() }),
  "digest.weekly": z.object({}).passthrough(),
  // Fase 3A (publicado pelo módulo portfolio ao pedir uma geração completa ou de seção)
  "portfolio.generate.requested": z.object({ versionId: uuid, usageId: uuid, section: z.string().nullable() }),
  // Fase 3B (migrations 20261205000200 e 20261205000400)
  "project.updated": z.object({
    ownerId: uuid, visibility: z.string(),
    fields: z.array(z.enum(["title", "description", "category", "tags"])).min(1),
  }),
  "mentor.updated": z.object({ mentorId: uuid }),
  "analytics.refresh": z.object({}).passthrough(),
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
