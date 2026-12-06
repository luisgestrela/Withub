import { admin } from "./supabase.js";
import { unwrap } from "./errors.js";

// Acesso à fila withub_events (pgmq) pelas funções da migration 20261202000200.
// Todas exigem a chave administrativa: a fila nunca é exposta ao navegador.
export function createQueue(db = admin) {
  return {
    async read(qty, visibilitySeconds) {
      return unwrap(await db.rpc("queue_read", { p_qty: qty, p_visibility_seconds: visibilitySeconds })) || [];
    },
    async archive(msgId) {
      unwrap(await db.rpc("queue_archive", { p_msg_id: msgId }));
    },
    async retry(msgId, delaySeconds) {
      unwrap(await db.rpc("queue_retry", { p_msg_id: msgId, p_delay_seconds: delaySeconds }));
    },
    async deadLetter(msgId, message, error) {
      unwrap(await db.rpc("queue_dead_letter", { p_msg_id: msgId, p_message: message, p_error: error }));
    },
    async health() {
      return unwrap(await db.rpc("queue_health")) || [];
    },
    // Idempotência: um evento já registrado em processed_events não é tratado de novo.
    async isProcessed(eventId) {
      const row = unwrap(await db.from("processed_events").select("event_id").eq("event_id", eventId).maybeSingle());
      return Boolean(row);
    },
    async markProcessed(eventId, eventType) {
      const { error } = await db.from("processed_events").insert({ event_id: eventId, event_type: eventType });
      // 23505 = já registrado por outra entrega simultânea; para nós, sucesso.
      if (error && error.code !== "23505") throw new Error(error.message);
    },
  };
}
