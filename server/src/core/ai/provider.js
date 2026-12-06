import { config } from "../config.js";
import { createAnthropicProvider } from "./anthropic.js";
import { createVoyageEmbedder } from "./voyage.js";

/**
 * Ponto único de configuração de IA do servidor (AI_PROVIDER, AI_MODEL, AI_API_KEY e,
 * para embeddings, AI_EMBEDDING_MODEL / AI_EMBEDDING_API_KEY). Usado pelos módulos
 * portfolio (geração), moderation (classificação) e matching (embeddings).
 *
 * @typedef {Object} GenerateResult
 * @property {object} object        Saída estruturada já validada pelo schema Zod
 * @property {string} model         Modelo que respondeu (pode ser o fallback)
 * @property {{ inputTokens: number, outputTokens: number }} usage
 *
 * @typedef {Object} AiProvider
 * @property {string} name
 * @property {(input: { system: string, user: string, schema: import("zod").ZodType, model?: string, maxTokens?: number, effort?: string }) => Promise<GenerateResult>} generateObject
 * @property {(input: { system: string, user: string }) => Promise<GenerateResult>} generateDraft  Portfólio (Fase 3A)
 *
 * @typedef {Object} Embedder
 * @property {string} model
 * @property {number} dimensions
 * @property {(texts: string[]) => Promise<{ vectors: number[][], tokens: number }>} embed
 */

// Erro que não adianta tentar de novo (recusa, saída inválida, chave ausente).
export class PermanentAiError extends Error {}

export function createAiProvider({ provider = config.aiProvider, ...options } = {}) {
  if (provider === "anthropic") return createAnthropicProvider(options);
  throw new Error(`AI_PROVIDER desconhecido: ${provider}`);
}

// Embeddings: a Anthropic não oferece esse endpoint; usamos a Voyage AI (parceira indicada).
export function createEmbedder(options = {}) {
  return createVoyageEmbedder(options);
}

// Custo estimado em US$ a partir do preço por milhão de tokens configurado.
export const estimateCost = ({ inputTokens = 0, outputTokens = 0 }, prices = config) =>
  Number(((inputTokens * prices.aiInputCostPerMTok + outputTokens * prices.aiOutputCostPerMTok) / 1e6).toFixed(6));
