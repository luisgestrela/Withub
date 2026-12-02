import { supabase } from "./supabase.js";

const base = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export const backendEnabled = !!base;

// Id de correlação: o mesmo valor aparece nos logs da API e no Sentry.
const newRequestId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// Chamada genérica ao backend com o token do Supabase.
// Devolve null quando o backend não está configurado ou não respondeu (ex.: serviço
// "acordando" no plano gratuito do Render), para o chamador cair no Supabase direto.
// Quando o backend respondeu, devolve { ok, status, data } (data = JSON ou texto).
export async function backendRequest(path, { method = "GET", body, timeoutMs = 8000, raw = false } = {}) {
  if (!base) return null;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return null;
    const res = await fetch(base + path, {
      method,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "X-Request-Id": newRequestId(),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    // 5xx e 429: trata como indisponível para o chamador usar o fallback.
    if (res.status >= 500 || res.status === 429) return null;
    if (raw && res.ok) return { ok: true, status: res.status, data: await res.blob() };
    const type = res.headers.get("content-type") || "";
    const data = res.status === 204 ? null : type.includes("application/json") ? await res.json() : await res.text();
    return { ok: res.ok, status: res.status, data };
  } catch {
    return null;
  }
}

// Atalho de leitura usado desde a Fase 1: devolve o JSON, { notFound } ou null.
export async function backendGet(path, options = {}) {
  const res = await backendRequest(path, options);
  if (!res) return null;
  if (res.status === 404) return { notFound: true };
  return res.ok ? res.data : null;
}
