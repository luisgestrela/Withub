import { useEffect, useRef, useState } from "react";
import { analytics, CONSENT_EVENT } from "../../services/analytics";

// Banner de cookies (LGPD): sem rastreamento até o aceite; a escolha fica guardada no navegador.
// Só aparece quando o analytics está configurado (VITE_POSTHOG_KEY).
export default function CookieConsentBanner() {
  const [open, setOpen] = useState(() => analytics.enabled && !analytics.getConsent());
  const acceptRef = useRef(null);

  useEffect(() => {
    analytics.start(); // aceite anterior: liga o PostHog nesta visita
    const onChange = (e) => setOpen(analytics.enabled && e.detail === null);
    window.addEventListener(CONSENT_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_EVENT, onChange);
  }, []);
  useEffect(() => { if (open) acceptRef.current?.focus(); }, [open]);

  if (!open) return null;
  const choose = (choice) => { analytics.setConsent(choice); setOpen(false); };
  return (
    <div role="dialog" aria-modal="false" aria-labelledby="cookie-title" aria-describedby="cookie-desc"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-white p-4 shadow-card sm:inset-x-auto sm:bottom-4 sm:right-4 sm:max-w-md sm:rounded-xl sm:border">
      <h2 id="cookie-title" className="text-sm font-bold text-ink">Cookies e métricas de uso</h2>
      <p id="cookie-desc" className="mt-1 text-sm text-ink">
        Usamos cookies de análise (PostHog) para entender como a plataforma é usada e melhorá-la. Nada é coletado sem a sua permissão
        e você pode mudar de ideia em “Preferências de cookies”, no menu do portal ou no rodapé.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button ref={acceptRef} type="button" onClick={() => choose("accepted")} className="btn-primary btn-sm">Aceitar</button>
        <button type="button" onClick={() => choose("rejected")} className="btn-secondary btn-sm">Recusar</button>
      </div>
    </div>
  );
}

// Link do rodapé para reabrir o banner.
export function CookiePreferencesLink({ className = "" }) {
  if (!analytics.enabled) return null;
  return <button type="button" onClick={() => analytics.clearConsent()} className={className}>Preferências de cookies</button>;
}
