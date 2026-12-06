import "./core/sentry.js";
import { config } from "./core/config.js";
import { logger } from "./core/logger.js";
import { Sentry } from "./core/sentry.js";
import { createApp } from "./app.js";
import { startWorker } from "./worker.js";

const server = createApp().listen(config.port, () => logger.info({ port: config.port, release: config.release }, "WitHub API no ar"));

// No plano free do Render não há background worker gratuito: com RUN_WORKER=true
// o worker roda dentro deste mesmo processo.
const worker = config.runWorker ? await startWorker() : null;

const stop = () => {
  worker?.stop();
  server.close(async () => { await Sentry.flush(2000); process.exit(0); });
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
