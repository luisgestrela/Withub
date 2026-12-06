import { Redis } from "ioredis";
import { config } from "./config.js";
import { logger } from "./logger.js";

// Adaptador de cache com duas implementações e a mesma interface:
//   get(key) -> valor | undefined, set(key, valor, ttlMs), del(key), delPrefix(prefix), ping()
// Memória para dev/testes; Redis (Upstash, via REDIS_URL) em produção, para o cache
// sobreviver quando o plano free do Render coloca a API para dormir.

export function createMemoryStore() {
  const items = new Map();
  return {
    kind: "memory",
    async get(key) {
      const item = items.get(key);
      if (!item) return undefined;
      if (Date.now() >= item.expires) { items.delete(key); return undefined; }
      return item.value;
    },
    async set(key, value, ttlMs) { items.set(key, { value, expires: Date.now() + ttlMs }); },
    async del(key) { items.delete(key); },
    async delPrefix(prefix) { for (const key of items.keys()) if (key.startsWith(prefix)) items.delete(key); },
    async ping() { return true; },
  };
}

export function createRedisStore(url, client = new Redis(url, { maxRetriesPerRequest: 2, enableOfflineQueue: false })) {
  client.on("error", (err) => logger.warn({ err: err.message }, "redis indisponível"));
  return {
    kind: "redis",
    async get(key) {
      const raw = await client.get(key);
      return raw == null ? undefined : JSON.parse(raw);
    },
    async set(key, value, ttlMs) { await client.set(key, JSON.stringify(value), "PX", Math.max(1, Math.round(ttlMs))); },
    async del(key) { await client.del(key); },
    async delPrefix(prefix) {
      let cursor = "0";
      do {
        const [next, keys] = await client.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 100);
        cursor = next;
        if (keys.length) await client.del(...keys);
      } while (cursor !== "0");
    },
    async ping() { return (await client.ping()) === "PONG"; },
    client,
  };
}

// Camada com "single flight": várias requisições simultâneas pela mesma chave vencida
// compartilham uma única ida ao Supabase. Se o Redis falhar, a leitura segue sem cache.
export function createCache(store) {
  const pending = new Map();
  const safe = async (fn, fallback) => {
    try { return await fn(); } catch (err) { logger.warn({ err: err.message }, "falha no cache"); return fallback; }
  };
  return {
    store,
    async wrap(key, ttlMs, loader) {
      const hit = await safe(() => store.get(key), undefined);
      if (hit !== undefined) return hit;
      if (!pending.has(key)) {
        pending.set(key, (async () => {
          const value = await loader();
          await safe(() => store.set(key, value, ttlMs));
          return value;
        })().finally(() => pending.delete(key)));
      }
      return pending.get(key);
    },
    del: (key) => safe(() => store.del(key)),
    delPrefix: (prefix) => safe(() => store.delPrefix(prefix)),
    ping: () => store.ping(),
  };
}

export const cache = createCache(config.redisUrl ? createRedisStore(config.redisUrl) : createMemoryStore());
