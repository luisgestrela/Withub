import { readFileSync } from "node:fs";
import { z } from "zod";

export const PROMPT_VERSION = "moderation-v1";
const SYSTEM = readFileSync(new URL("./prompts/moderation-v1.txt", import.meta.url), "utf8");

export const MODERATION_CATEGORIES = ["ok", "ofensivo", "assedio", "spam", "dados_pessoais", "outro"];

// Saída estruturada exigida do modelo.
export const ModerationVerdict = z.object({
  allowed: z.boolean(),
  category: z.enum(MODERATION_CATEGORIES),
  reason: z.string().max(500),
});

const KIND_LABEL = { comment: "comentário em um projeto", message: "mensagem em um grupo de mentores", project: "título e descrição de um projeto público" };

export function buildUserPrompt({ entityType, text }) {
  const safe = String(text).replace(/<\/?conteudo>/gi, "");
  return `Tipo: ${KIND_LABEL[entityType] || entityType}.\n<conteudo>\n${safe}\n</conteudo>`;
}

// Resposta incoerente (ex.: allowed=true com categoria de problema) conta como dúvida: fica oculto.
export function normalizeVerdict(verdict) {
  if (verdict.allowed && verdict.category === "ok") return { allowed: true, category: "ok", reason: verdict.reason };
  return { allowed: false, category: verdict.category === "ok" ? "outro" : verdict.category, reason: verdict.reason || "Classificação incerta." };
}

export async function classify(provider, { entityType, text, model }) {
  const result = await provider.generateObject({
    system: SYSTEM, user: buildUserPrompt({ entityType, text }), schema: ModerationVerdict,
    model, maxTokens: 1024, effort: "low",
  });
  return { ...normalizeVerdict(result.object), model: result.model, usage: result.usage };
}
