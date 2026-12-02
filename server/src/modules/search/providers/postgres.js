import { unwrap } from "../../../core/errors.js";

// Provider Postgres: chama as RPCs search_projects e search_mentors
// (migration 20261203000100) com o cliente do usuário, então can_view_project vale.
export function createPostgresProvider() {
  return {
    name: "postgres",
    async searchProjects(db, { q, category, cursor, limit }) {
      const rows = unwrap(await db.rpc("search_projects", {
        p_query: q, p_category: category || null, p_cursor: cursor, p_limit: limit,
      })) || [];
      return rows.map((row) => ({ id: row.id, score: Number(row.score) }));
    },
    async searchMentors(db, { q, cursor, limit }) {
      const rows = unwrap(await db.rpc("search_mentors", { p_query: q, p_cursor: cursor, p_limit: limit })) || [];
      return rows.map((row) => ({ id: row.id, score: Number(row.score) }));
    },
  };
}
