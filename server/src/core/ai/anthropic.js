import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { config } from "../config.js";
import { PermanentAiError } from "./provider.js";

// Modelos com fallback de recusa feito pelo próprio servidor da API ("default").
// Haiku não tem: lá uma recusa volta como stop_reason "refusal" e o chamador decide.
const SERVER_FALLBACK = /^claude-(opus-5|fable-5|sonnet-5-5)/;

// Provedor Anthropic (SDK oficial) com saída estruturada validada por Zod.
export function createAnthropicProvider({ apiKey = config.aiApiKey, model = config.aiModel, client } = {}) {
  const anthropic = client || (apiKey ? new Anthropic({ apiKey, maxRetries: 2, timeout: 5 * 60 * 1000 }) : null);

  async function generateObject({ system, user, schema, model: requestModel = model, maxTokens = 16000, effort }) {
    if (!anthropic) throw new PermanentAiError("AI_API_KEY não configurada.");
    const fallback = SERVER_FALLBACK.test(requestModel);
    let response;
    try {
      response = await anthropic.beta.messages.parse({
        model: requestModel,
        max_tokens: maxTokens,
        ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
        output_config: { ...(effort ? { effort } : {}), format: betaZodOutputFormat(schema) },
        system,
        messages: [{ role: "user", content: user }],
      });
    } catch (err) {
      if (err instanceof Anthropic.BadRequestError || err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        throw new PermanentAiError(`IA recusou o pedido (${err.status}).`);
      }
      throw err; // 429, 5xx e rede: o worker tenta de novo com backoff
    }
    if (response.stop_reason === "refusal") throw new PermanentAiError("O modelo recusou o pedido.");
    if (response.stop_reason === "max_tokens") throw new PermanentAiError("A resposta da IA ficou longa demais.");
    if (!response.parsed_output) throw new PermanentAiError("A IA devolveu uma saída fora do formato.");
    return {
      object: response.parsed_output,
      model: response.model,
      usage: { inputTokens: response.usage?.input_tokens || 0, outputTokens: response.usage?.output_tokens || 0 },
    };
  }

  return {
    name: "anthropic",
    generateObject,
    // Portfólio (Fase 3A): mesmo comportamento de antes, agora sobre generateObject.
    async generateDraft({ system, user }) {
      const { PortfolioDraftForModel } = await import("../../modules/portfolio/schema.js");
      return generateObject({ system, user, schema: PortfolioDraftForModel, maxTokens: 16000, effort: "medium" });
    },
  };
}
