// Gera os embeddings dos projetos e mentores que já existiam antes da Fase 3B.
// Idempotente: entidades cujo texto não mudou são puladas (hash do conteúdo).
// Uso: cd server && node --env-file=../.env scripts/embeddings-backfill.js [--projects] [--mentors] [--dry-run]
import { admin } from "../src/core/supabase.js";
import { unwrap } from "../src/core/errors.js";
import { createEmbedder } from "../src/core/ai/provider.js";
import { embedMentor, embedProject } from "../src/modules/matching/service.js";

const args = new Set(process.argv.slice(2));
const all = !args.has("--projects") && !args.has("--mentors");
const dryRun = args.has("--dry-run");
const PAGE = 200;
const embedder = createEmbedder();

async function eachPage(table, column, filter, fn) {
  for (let from = 0; ; from += PAGE) {
    let query = admin.from(table).select(column).order(column).range(from, from + PAGE - 1);
    query = filter(query);
    const rows = unwrap(await query);
    for (const row of rows) await fn(row[column]);
    if (rows.length < PAGE) break;
  }
}

const count = { updated: 0, unchanged: 0, skipped: 0, failed: 0 };
async function processEntity(fn, id) {
  if (dryRun) { count.skipped += 1; return; }
  try { count[await fn(admin, embedder, id)] += 1; } catch (err) { count.failed += 1; console.error(`Falha em ${id}: ${err.message}`); }
}

if (all || args.has("--projects")) {
  await eachPage("projects", "id", (q) => q.is("deleted_at", null), (id) => processEntity(embedProject, id));
}
if (all || args.has("--mentors")) {
  await eachPage("profiles", "id", (q) => q.eq("role", "mentor"), (id) => processEntity(embedMentor, id));
}
console.log(`${dryRun ? "[simulação] " : ""}Modelo ${embedder.model}: ${count.updated} gerados, ${count.unchanged} sem mudança, ${count.skipped} pulados, ${count.failed} falhas.`);
if (count.failed) process.exitCode = 1;
