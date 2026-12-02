import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { config } from "../../../core/config.js";
import { PortfolioDraftForModel } from "../schema.js";
import { PermanentAiError } from "./provider.js";

// Provedor Anthropic (SDK oficial) com saída estruturada validada por Zod.
// Com o fallback do servidor ligado ("default"), se o modelo recusar um pedido por
// política, a própria API tenta outro modelo na mesma chamada.
export function createAnthropicProvider({ apiKey = config.aiApiKey, model = config.aiModel, client } = {}) {
  const anthropic = client || (apiKey ? new Anthropic({ apiKey, maxRetries: 2, timeout: 5 * 60 * 1000 }) : null);
  return {
    name: "anthropic",
    async generateDraft({ system, user }) {
      if (!anthropic) throw new PermanentAiError("AI_API_KEY não configurada.");
      let response;
      try {
        response = await anthropic.beta.messages.parse({
          model,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: "medium", format: betaZodOutputFormat(PortfolioDraftForModel) },
          system,
          messages: [{ role: "user", content: user }],
        });
      } catch (err) {
        if (err instanceof Anthropic.BadRequestError || err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
          throw new PermanentAiError(`IA recusou o pedido (${err.status}).`);
        }
        throw err; // 429, 5xx e rede: o worker tenta de novo com backoff
      }
      if (response.stop_reason === "refusal") throw new PermanentAiError("O modelo recusou gerar o portfólio.");
      if (response.stop_reason === "max_tokens") throw new PermanentAiError("A resposta da IA ficou longa demais.");
      if (!response.parsed_output) throw new PermanentAiError("A IA devolveu uma saída fora do formato.");
      return {
        object: response.parsed_output,
        model: response.model,
        usage: { inputTokens: response.usage?.input_tokens || 0, outputTokens: response.usage?.output_tokens || 0 },
      };
    },
  };
}
