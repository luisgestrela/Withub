import { supabase } from "./supabase.js";

const base = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export const backendEnabled = !!base;

// Id de correlação: o mesmo valor aparece nos logs da API e no Sentry.
const newRequestId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// Chamada genérica ao backend com o token do Supabase.
// Devolve null quando o backend não está configurado ou não respondeu (ex.: serviço
// "acordando" no plano gratuito do Render), para o chamador cair no Supabase direto.
// Quando o backend respondeu, devolve { ok, status, data } (data = JSON ou texto).
// Opções extras: rawBody + contentType (envio de arquivo), headers, auth=false (rotas
// públicas, sem sessão) e allErrors=true (devolve também 429/5xx, com a mensagem da API).
export async function backendRequest(path, { method = "GET", body, rawBody, contentType, headers = {}, auth = true, allErrors = false, timeoutMs = 8000, raw = false } = {}) {
  if (!base) return null;
  try {
    let authHeader = {};
    if (auth) {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return null;
      authHeader = { Authorization: `Bearer ${session.access_token}` };
    }
    const res = await fetch(base + path, {
      method,
      headers: {
        ...authHeader,
        "X-Request-Id": newRequestId(),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(rawBody !== undefined && contentType ? { "Content-Type": contentType } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : rawBody,
      signal: AbortSignal.timeout(timeoutMs),
    });
    // 5xx e 429: trata como indisponível para o chamador usar o fallback.
    if (!allErrors && (res.status >= 500 || res.status === 429)) return null;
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
