import * as Sentry from "@sentry/react";

// Sentry no navegador. Sem VITE_SENTRY_DSN nada é enviado (dev e preview funcionam sem conta).
// O release é o commit do deploy, injetado pelo vite.config.js (RENDER_GIT_COMMIT).
const dsn = import.meta.env.VITE_SENTRY_DSN;

export function initSentry() {
  if (!dsn) return;
  Sentry.init({
    dsn,
    release: import.meta.env.VITE_SENTRY_RELEASE || "dev",
    environment: import.meta.env.MODE,
    sendDefaultPii: false,
    tracesSampleRate: 0,
  });
}

export { Sentry };
