import { config } from "../config.js";
import { PermanentAiError } from "./provider.js";

const ENDPOINT = "https://api.voyageai.com/v1/embeddings";
const MAX_BATCH = 64;

// Embeddings pela API REST da Voyage AI (sem pacote novo: fetch nativo do Node 20+).
// output_dimension fixo em 1024 = dimensão da coluna embeddings.vector.
export function createVoyageEmbedder({
  apiKey = config.aiEmbeddingApiKey, model = config.aiEmbeddingModel, dimensions = config.aiEmbeddingDimensions,
  fetchImpl = globalThis.fetch,
} = {}) {
  return {
    model,
    dimensions,
    async embed(texts) {
      if (!apiKey) throw new PermanentAiError("AI_EMBEDDING_API_KEY não configurada.");
      const vectors = [];
      let tokens = 0;
      for (let i = 0; i < texts.length; i += MAX_BATCH) {
        const batch = texts.slice(i, i + MAX_BATCH);
        const res = await fetchImpl(ENDPOINT, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ input: batch, model, input_type: "document", output_dimension: dimensions }),
          signal: AbortSignal.timeout(30_000),
        });
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw new PermanentAiError(`Voyage recusou o pedido (${res.status}).`);
        }
        if (!res.ok) throw new Error(`Voyage indisponível (${res.status}).`); // o worker tenta de novo
        const body = await res.json();
        const data = [...(body.data || [])].sort((a, b) => a.index - b.index);
        if (data.length !== batch.length || data.some((d) => d.embedding?.length !== dimensions)) {
          throw new PermanentAiError("A Voyage devolveu vetores fora do formato esperado.");
        }
        vectors.push(...data.map((d) => d.embedding));
        tokens += body.usage?.total_tokens || 0;
      }
      return { vectors, tokens };
    },
  };
}
