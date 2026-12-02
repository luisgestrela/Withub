import * as Sentry from "@sentry/node";
import { config } from "./config.js";

// Sem SENTRY_DSN o SDK não envia nada, então dev e testes não precisam de conta.
export const sentryEnabled = Boolean(config.sentryDsn);
if (sentryEnabled) {
  Sentry.init({
    dsn: config.sentryDsn,
    release: config.release,
    environment: config.env,
    tracesSampleRate: 0,
    sendDefaultPii: false,
  });
}

export { Sentry };
