import { config } from "../../../core/config.js";
import { createAnthropicProvider } from "./anthropic.js";

/**
 * Contrato do provedor de IA do portfólio (escolhido por AI_PROVIDER).
 *
 * @typedef {Object} GenerateResult
 * @property {object} object        Saída estruturada já no formato PortfolioDraftForModel
 * @property {string} model         Modelo que respondeu (pode ser o fallback)
 * @property {{ inputTokens: number, outputTokens: number }} usage
 *
 * @typedef {Object} AiProvider
 * @property {string} name
 * @property {(input: { system: string, user: string }) => Promise<GenerateResult>} generateDraft
 */

// Erro que não adianta tentar de novo (recusa, saída inválida, chave ausente).
export class PermanentAiError extends Error {}

export function createAiProvider({ provider = config.aiProvider, ...options } = {}) {
  if (provider === "anthropic") return createAnthropicProvider(options);
  throw new Error(`AI_PROVIDER desconhecido: ${provider}`);
}

// Custo estimado em US$ a partir do preço por milhão de tokens configurado.
export const estimateCost = ({ inputTokens = 0, outputTokens = 0 }, prices = config) =>
  Number(((inputTokens * prices.aiInputCostPerMTok + outputTokens * prices.aiOutputCostPerMTok) / 1e6).toFixed(6));
