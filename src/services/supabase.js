import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Sem .env a página pública continua abrindo; login e dados falham com erro claro no console.
export const supabaseConfigured = Boolean(url && publishableKey);
if (!supabaseConfigured) {
  console.error("Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no arquivo .env.");
}

// Apenas a chave publishable pode ser usada no cliente. A secret key nunca deve
// receber o prefixo VITE_ nem ser importada por código executado no navegador.
export const supabase = createClient(url || "https://supabase-nao-configurado.invalid", publishableKey || "chave-ausente", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
