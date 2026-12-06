import { createPostgresProvider } from "./providers/postgres.js";

/**
 * Contrato de um provedor de busca. Hoje só existe o provider Postgres (pg_trgm + tsvector).
 * Na etapa B, se o volume pedir, um provider Meilisearch implementa a mesma interface e é
 * mantido em dia pelos eventos project.* da fila; as rotas não mudam.
 *
 * @typedef {Object} SearchHit
 * @property {string} id
 * @property {number} score
 *
 * @typedef {Object} SearchProvider
 * @property {string} name
 * @property {(db: object, q: { q: string, category?: string, cursor: string|null, limit: number }) => Promise<SearchHit[]>} searchProjects
 *   Devolve até limit+1 resultados visíveis para o usuário do cliente `db`, do mais relevante ao menos.
 * @property {(db: object, q: { q: string, cursor: string|null, limit: number }) => Promise<SearchHit[]>} searchMentors
 */

export function createSearchProvider(kind = process.env.SEARCH_PROVIDER || "postgres") {
  if (kind === "postgres") return createPostgresProvider();
  throw new Error(`Provider de busca desconhecido: ${kind}`);
}
