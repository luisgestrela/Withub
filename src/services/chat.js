import { supabase } from "./supabase.js";
import { mapMessageRows } from "./database.js";

// Tempo real de uma conversa (Supabase Realtime):
//  - Postgres Changes em messages, filtrado pela conversa (a RLS limita quem recebe);
//  - Broadcast "typing" para o indicador de "digitando";
//  - Presence para saber quem está com a conversa aberta.
// O canal é privado ("chat:<id>"): só membros entram (RLS em realtime.messages).
export function subscribeToConversation(conversationId, { userId, userName, onMessage, onTyping, onPresence, cache = {} }) {
  const channel = supabase.channel(`chat:${conversationId}`, {
    config: { private: true, broadcast: { self: false }, presence: { key: userId } },
  });

  const deliver = async ({ new: row }) => {
    const [message] = await mapMessageRows([row], cache);
    onMessage?.(message);
  };
  // UPDATE: mensagem de grupo aprovada pela moderação (Fase 3B) chega aos outros membros
  // nesse momento; para o autor, atualiza o selo "em análise". A RLS decide quem recebe.
  channel
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` }, deliver)
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` }, deliver)
    .on("broadcast", { event: "typing" }, ({ payload }) => {
      if (payload?.userId && payload.userId !== userId) onTyping?.(payload);
    })
    .on("presence", { event: "sync" }, () => {
      const state = channel.presenceState();
      onPresence?.(Object.keys(state).filter((key) => key !== userId));
    })
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") await channel.track({ userId, name: userName, at: Date.now() });
    });

  let lastTyping = 0;
  return {
    // Avisa que o usuário está digitando (no máximo a cada 2 s).
    typing() {
      const now = Date.now();
      if (now - lastTyping < 2000) return;
      lastTyping = now;
      channel.send({ type: "broadcast", event: "typing", payload: { userId, name: userName } });
    },
    unsubscribe() {
      supabase.removeChannel(channel);
    },
  };
}

// Atualiza o contador de não lidas quando chega mensagem em qualquer conversa.
// A RLS de messages faz cada usuário receber só as das próprias conversas.
export function subscribeToNewMessages(onChange) {
  const channel = supabase.channel(`inbox:${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => onChange?.())
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, () => onChange?.())
    .subscribe();
  return () => supabase.removeChannel(channel);
}
