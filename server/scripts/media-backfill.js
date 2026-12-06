// Reprocessa a mídia que já existia antes da Fase 2:
//   - imagens sem variantes → evento media.image_uploaded
//   - arquivos restritos ainda "pending" → evento media.file_uploaded (exige CLAMAV_HOST no worker)
// Uso: cd server && node --env-file=../.env scripts/media-backfill.js [--images] [--files]
import { admin } from "../src/core/supabase.js";
import { unwrap } from "../src/core/errors.js";

const args = new Set(process.argv.slice(2));
const all = !args.has("--images") && !args.has("--files");

async function emit(type, projectId, payload) {
  unwrap(await admin.rpc("emit_event", { p_type: type, p_project_id: projectId, p_payload: payload }));
}

let images = 0, files = 0;
if (all || args.has("--images")) {
  const rows = unwrap(await admin.from("project_images").select("id,project_id,storage_path,variants").eq("variants", "{}").limit(10000));
  for (const row of rows) { await emit("media.image_uploaded", row.project_id, { imageId: row.id, storagePath: row.storage_path }); images += 1; }
}
if (all || args.has("--files")) {
  const rows = unwrap(await admin.from("project_restricted_files").select("id,project_id,storage_path").eq("scan_status", "pending").limit(10000));
  for (const row of rows) { await emit("media.file_uploaded", row.project_id, { fileId: row.id, storagePath: row.storage_path }); files += 1; }
}
console.log(`Eventos publicados: ${images} imagens, ${files} arquivos.`);
