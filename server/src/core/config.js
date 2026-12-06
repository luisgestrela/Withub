const required = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
};
const number = (name, fallback) => Number(process.env[name]) || fallback;

const supabaseUrl = required("SUPABASE_URL").replace(/\/$/, "");

export const config = {
  port: Number(process.env.PORT) || 3000,
  env: process.env.NODE_ENV || "development",
  supabaseUrl,
  publishableKey: required("SUPABASE_PUBLISHABLE_KEY"),
  secretKey: required("SUPABASE_SECRET_KEY"),
  jwksUrl: process.env.SUPABASE_JWKS_URL || `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
  allowedOrigins: (process.env.ALLOWED_ORIGINS || "http://localhost:5173")
    .split(",").map((origin) => origin.trim().replace(/\/$/, "")).filter(Boolean),

  // Cache: sem REDIS_URL usa memória (dev); com REDIS_URL usa Redis (Upstash).
  redisUrl: process.env.REDIS_URL || "",
  feedTtlMs: number("FEED_CACHE_TTL_MS", 30_000),
  mentorsTtlMs: number("MENTORS_CACHE_TTL_MS", 60_000),

  // Limites de requisição por minuto.
  rateLimitIp: number("RATE_LIMIT_IP_PER_MIN", 120),
  rateLimitUser: number("RATE_LIMIT_USER_PER_MIN", 300),

  // Observabilidade. O Render informa o commit do deploy em RENDER_GIT_COMMIT.
  sentryDsn: process.env.SENTRY_DSN || "",
  release: process.env.SENTRY_RELEASE || process.env.RENDER_GIT_COMMIT || "dev",
  logLevel: process.env.LOG_LEVEL || (process.env.NODE_ENV === "test" ? "silent" : "info"),

  // Worker da fila de eventos.
  runWorker: process.env.RUN_WORKER === "true",
  workerBatchSize: number("WORKER_BATCH_SIZE", 10),
  workerIdleMs: number("WORKER_IDLE_MS", 5_000),

  // Fase 2 · Notificações (e-mail com Resend, push com VAPID). Vazio = canal desligado.
  publicAppUrl: (process.env.PUBLIC_APP_URL || "http://localhost:5173").replace(/\/$/, ""),
  resendApiKey: process.env.RESEND_API_KEY || "",
  emailFrom: process.env.EMAIL_FROM || "WitHub <nao-responda@example.com>",
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || "",

  // Fase 2 · Mídia. CLAMAV_HOST aceita "host" ou "host:porta" (padrão 3310).
  clamavHost: (process.env.CLAMAV_HOST || "").split(":")[0],
  clamavPort: Number((process.env.CLAMAV_HOST || "").split(":")[1]) || 3310,
  // Limpeza de órfãos começa em simulação: só lista no log até MEDIA_CLEANUP_DRY_RUN=false.
  mediaCleanupDryRun: process.env.MEDIA_CLEANUP_DRY_RUN !== "false",

  // Fase 3A · Credenciais. Chave Ed25519 (PEM PKCS#8 ou JWK) gerada por scripts/generate-credential-key.js.
  credentialSigningKey: (process.env.CREDENTIAL_SIGNING_KEY || "").replace(/\\n/g, "\n"),
  // Endereço público desta API (emissor das credenciais e links de compartilhamento).
  // O Render informa RENDER_EXTERNAL_URL automaticamente.
  publicApiUrl: (process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, ""),
  verifyRateLimit: number("VERIFY_RATE_LIMIT_PER_MIN", 30),

  // Fase 3A · IA do portfólio.
  aiProvider: process.env.AI_PROVIDER || "anthropic",
  aiModel: process.env.AI_MODEL || "claude-opus-5-5",
  aiApiKey: process.env.AI_API_KEY || "",
  aiDailyLimit: number("AI_DAILY_LIMIT", 5),
  aiSectionDailyLimit: number("AI_SECTION_DAILY_LIMIT", 20),
  // Preço por milhão de tokens (US$) para estimar o custo de cada versão. Padrão: Claude Opus 5.5.
  aiInputCostPerMTok: Number(process.env.AI_INPUT_COST_PER_MTOK) || 4,
  aiOutputCostPerMTok: Number(process.env.AI_OUTPUT_COST_PER_MTOK) || 20,
  // Token do servidor (opcional) para a API do GitHub; nunca o token do usuário.
  githubToken: process.env.GITHUB_TOKEN || "",

  // Fase 3B · Matching. Embeddings pela Voyage AI; a dimensão precisa bater com a coluna
  // embeddings.vector (migration 20261205000200).
  aiEmbeddingModel: process.env.AI_EMBEDDING_MODEL || "voyage-3.5",
  aiEmbeddingApiKey: process.env.AI_EMBEDDING_API_KEY || "",
  aiEmbeddingDimensions: 1024,
  matchingMaxActive: number("MATCHING_MAX_ACTIVE", 5),
  // Fase 3B · Moderação. Classificação curta e frequente: modelo mais barato por padrão.
  aiModerationModel: process.env.AI_MODERATION_MODEL || "claude-haiku-5-5",
};
