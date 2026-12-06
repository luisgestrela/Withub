import { readFileSync } from "node:fs";

// Respostas de IA gravadas (test/fixtures/ai): os testes nunca chamam a rede.
export const loadFixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/ai/${name}.json`, import.meta.url), "utf8"));

// Cliente Anthropic falso: devolve as respostas gravadas em ordem e guarda cada pedido.
export function recordedAnthropicClient(...names) {
  const queue = names.map((n) => (typeof n === "string" ? loadFixture(n) : n));
  const requests = [];
  return {
    requests,
    beta: {
      messages: {
        async parse(params) {
          requests.push(params);
          const next = queue.shift();
          if (!next) throw new Error("nenhuma resposta gravada restante");
          if (next instanceof Error) throw next;
          return next;
        },
      },
    },
  };
}

// fetch falso para a Voyage: responde com o fixture gravado e guarda o pedido.
export function recordedFetch(name, { status = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: status >= 200 && status < 300, status, json: async () => loadFixture(name) };
  };
  return { fetchImpl, calls };
}
