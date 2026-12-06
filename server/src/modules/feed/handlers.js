import { EVENT_TYPES } from "../../core/events.js";

// Handlers do worker. Nesta fase eles só registram o evento no log; os módulos das
// próximas fases (notificações, mídia, agenda, moderação) assumem os tipos que lhes cabem.
// Registrar no log é idempotente: rodar duas vezes não muda nada no sistema.
export const logHandlers = Object.fromEntries(EVENT_TYPES.map((type) => [
  type,
  async (event, { log }) => {
    log.info({ eventId: event.id, type: event.type, projectId: event.projectId, actorId: event.actorId }, "evento recebido");
  },
]));
