import { pathToFileURL } from "node:url";
import { parseEvent } from "./core/events.js";
import { logger as rootLogger } from "./core/logger.js";
import { Sentry } from "./core/sentry.js";

export const MAX_ATTEMPTS = 5;

// Backoff exponencial em segundos: 10, 20, 40, 80... com teto de 5 minutos.
export const backoffSeconds = (attempt) => Math.min(300, 5 * 2 ** Math.max(1, attempt));

// Trata uma mensagem da fila. Regras:
// - evento fora do contrato vai direto para a DLQ (tentar de novo não resolve);
// - evento já processado (mesmo event.id) é só arquivado: idempotência;
// - erro no handler: tenta de novo com backoff; na 5ª falha vai para a DLQ.
export async function handleMessage(msg, { queue, handlers, log = rootLogger }) {
  let event;
  try {
    event = parseEvent(msg.message);
  } catch (err) {
    log.warn({ msgId: msg.msg_id, err: err.message }, "evento inválido enviado para a DLQ");
    await queue.deadLetter(msg.msg_id, msg.message, `Evento inválido: ${err.message}`);
    return "invalid";
  }
  const eventLog = log.child({ eventId: event.id, type: event.type, msgId: msg.msg_id, attempt: msg.read_ct });

  if (await queue.isProcessed(event.id)) {
    await queue.archive(msg.msg_id);
    eventLog.info("evento repetido ignorado");
    return "duplicate";
  }

  const handler = handlers[event.type];
  try {
    // attempt/lastAttempt: handlers que precisam de um desfecho seguro na última tentativa
    // (ex.: moderação oculta o conteúdo em vez de deixá-lo pendente na DLQ).
    if (handler) await handler(event, { log: eventLog, attempt: msg.read_ct, lastAttempt: msg.read_ct >= MAX_ATTEMPTS });
    else eventLog.warn("sem handler para o tipo; evento só registrado");
    await queue.markProcessed(event.id, event.type);
    await queue.archive(msg.msg_id);
    return "done";
  } catch (err) {
    if (msg.read_ct >= MAX_ATTEMPTS) {
      eventLog.error({ err: err.message }, "evento enviado para a DLQ após 5 falhas");
      Sentry.withScope((scope) => { scope.setTag("event_type", event.type); scope.setTag("event_id", event.id); Sentry.captureException(err); });
      await queue.deadLetter(msg.msg_id, msg.message, err.message);
      return "dead";
    }
    const delay = backoffSeconds(msg.read_ct);
    eventLog.warn({ err: err.message, retryInSeconds: delay }, "falha no handler; nova tentativa agendada");
    await queue.retry(msg.msg_id, delay);
    return "retry";
  }
}

// Lê a fila em lote e despacha. Quando não há nada, espera idleMs antes de ler de novo.
export function createWorker({ queue, handlers, batchSize = 10, idleMs = 5_000, visibilitySeconds = 30, log = rootLogger }) {
  let running = false, timer = null, wake = null;
  const sleep = (ms) => new Promise((resolve) => { wake = resolve; timer = setTimeout(resolve, ms); });

  async function tick() {
    const batch = await queue.read(batchSize, visibilitySeconds);
    for (const msg of batch) await handleMessage(msg, { queue, handlers, log });
    return batch.length;
  }

  async function loop() {
    while (running) {
      let processed = 0;
      try {
        processed = await tick();
      } catch (err) {
        log.error({ err: err.message }, "falha ao ler a fila");
        Sentry.captureException(err);
      }
      if (running && processed < batchSize) await sleep(idleMs);
    }
  }

  return {
    tick,
    start() {
      if (running) return;
      running = true;
      log.info({ batchSize, idleMs }, "worker da fila iniciado");
      loop();
    },
    stop() {
      running = false;
      clearTimeout(timer);
      wake?.();
    },
  };
}

// Junta os handlers de vários módulos: um evento pode ter mais de um consumidor,
// executados em sequência. Cada handler é idempotente, então uma nova tentativa
// depois de falha parcial não duplica efeitos.
export function composeHandlers(...maps) {
  const byType = new Map();
  for (const map of maps) for (const [type, fn] of Object.entries(map)) byType.set(type, [...(byType.get(type) || []), fn]);
  return Object.fromEntries([...byType].map(([type, fns]) => [type, async (event, ctx) => { for (const fn of fns) await fn(event, ctx); }]));
}

// Monta o worker com a fila real e os handlers dos módulos.
export async function startWorker() {
  const [
    { config }, { createQueue }, { logHandlers }, { notificationHandlers }, { mediaHandlers }, { credentialHandlers }, { portfolioHandlers },
    { matchingHandlers }, { moderationHandlers }, { analyticsHandlers },
  ] = await Promise.all([
    import("./core/config.js"), import("./core/queue.js"), import("./modules/feed/handlers.js"),
    import("./modules/notifications/handlers.js"), import("./modules/media/handlers.js"),
    import("./modules/credentials/handlers.js"), import("./modules/portfolio/handlers.js"),
    import("./modules/matching/handlers.js"), import("./modules/moderation/handlers.js"), import("./modules/analytics/handlers.js"),
  ]);
  const worker = createWorker({
    queue: createQueue(),
    // Moderação antes dos demais: o conteúdo fica visível o quanto antes.
    handlers: composeHandlers(logHandlers, moderationHandlers(), notificationHandlers(), mediaHandlers(), credentialHandlers(),
      portfolioHandlers(), matchingHandlers(), analyticsHandlers()),
    batchSize: config.workerBatchSize, idleMs: config.workerIdleMs,
  });
  worker.start();
  return worker;
}

// `node src/worker.js` roda o worker como processo separado (withub-worker no Render).
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const worker = await startWorker();
  const stop = async () => { worker.stop(); await Sentry.flush(2000); process.exit(0); };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
