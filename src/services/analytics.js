// Analytics de produto (PostHog) com consentimento LGPD.
// Regras:
//   * nada é carregado nem enviado antes de o usuário aceitar o banner de cookies;
//   * eventos disparados antes do aceite são descartados (não ficam em fila);
//   * recusar desliga e limpa o PostHog, se já tiver sido carregado;
//   * o usuário é identificado só pelo id interno (nunca e-mail ou nome).
export const CONSENT_KEY = "withub.cookie-consent.v1";
export const CONSENT_EVENT = "withub:cookie-consent";
export const TRACKED_EVENTS = new Set([
  "signup_completed", "project_created", "mentorship_requested", "project_published", "portfolio_generated", "portfolio_shared",
]);

export function createAnalytics({ storage, loadClient, apiKey, host, emit = () => {} }) {
  let client = null;
  let loading = null;
  let userId = null;
  const enabled = Boolean(apiKey);

  const getConsent = () => {
    try {
      const value = JSON.parse(storage?.getItem(CONSENT_KEY) || "null");
      return value?.choice === "accepted" || value?.choice === "rejected" ? value : null;
    } catch {
      return null;
    }
  };
  const accepted = () => enabled && getConsent()?.choice === "accepted";

  function ensureClient() {
    if (!accepted()) return Promise.resolve(null);
    loading ||= loadClient().then((posthog) => {
      posthog.init(apiKey, {
        api_host: host,
        autocapture: false,
        capture_pageview: true,
        disable_session_recording: true,
        person_profiles: "identified_only",
        persistence: "localStorage+cookie",
      });
      if (userId) posthog.identify(userId);
      client = posthog;
      return posthog;
    }).catch(() => { loading = null; return null; });
    return loading;
  }

  return {
    enabled,
    getConsent,
    setConsent(choice) {
      if (choice !== "accepted" && choice !== "rejected") throw new Error("Escolha inválida.");
      storage?.setItem(CONSENT_KEY, JSON.stringify({ choice, at: new Date().toISOString(), version: 1 }));
      if (choice === "accepted") ensureClient();
      else if (client) { client.opt_out_capturing(); client.reset(); }
      emit(choice);
    },
    // Reabre o banner (link "Preferências de cookies").
    clearConsent() { storage?.removeItem(CONSENT_KEY); emit(null); },
    // Liga a sessão depois de um reload, quando o aceite já está guardado.
    start() { return ensureClient(); },
    setUser(id) {
      const next = id || null;
      if (next === userId) return;
      userId = next;
      if (!client) return;
      if (userId) client.identify(userId); else client.reset();
    },
    track(event, properties = {}) {
      if (!TRACKED_EVENTS.has(event) || !accepted()) return false;
      ensureClient().then((posthog) => posthog?.capture(event, properties));
      return true;
    },
  };
}

const env = import.meta.env || {};
const browserStorage = typeof window !== "undefined" ? window.localStorage : null;

export const analytics = createAnalytics({
  storage: browserStorage,
  apiKey: env.VITE_POSTHOG_KEY || "",
  host: env.VITE_POSTHOG_HOST || "https://eu.i.posthog.com",
  loadClient: () => import("posthog-js").then((m) => m.default),
  emit: (choice) => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: choice })); },
});

export const track = (event, properties) => analytics.track(event, properties);
