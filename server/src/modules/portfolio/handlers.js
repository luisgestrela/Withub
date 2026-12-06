import { admin } from "../../core/supabase.js";
import { createAiProvider } from "./ai/provider.js";
import { runGeneration } from "./generator.js";

// Handler do worker: geração do portfólio (completa ou de uma seção).
export function portfolioHandlers({ db = admin, provider } = {}) {
  let ai = provider;
  return {
    "portfolio.generate.requested": (event, { log }) => {
      ai ||= createAiProvider();
      return runGeneration(db, ai, event, log);
    },
  };
}
