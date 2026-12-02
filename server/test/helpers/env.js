// Variáveis mínimas para importar os módulos do servidor nos testes (sem Supabase real).
process.env.SUPABASE_URL ||= "http://127.0.0.1:9";
process.env.SUPABASE_PUBLISHABLE_KEY ||= "pub";
process.env.SUPABASE_SECRET_KEY ||= "sec";
process.env.NODE_ENV = "test";
process.env.PUBLIC_APP_URL ||= "https://withub.test";

export const silentLog = { info() {}, warn() {}, error() {}, child() { return silentLog; } };
