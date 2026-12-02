import { unwrap } from "../../core/errors.js";
import { config } from "../../core/config.js";
import { MEDIA_BUCKET } from "../../core/media-urls.js";
import { makeAvatar, makeImageVariants, variantPath } from "./images.js";
import { scanBuffer } from "./clamav.js";

export const FILES_BUCKET = "withub-project-files";
export const AVATARS_BUCKET = "withub-avatars";
const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

async function download(db, bucket, path) {
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error) throw new Error(`Falha ao baixar ${bucket}/${path}: ${error.message}`);
  return Buffer.from(await data.arrayBuffer());
}

async function upload(db, bucket, path, buffer, contentType) {
  const { error } = await db.storage.from(bucket).upload(path, buffer, { contentType, upsert: true, cacheControl: "31536000" });
  if (error) throw new Error(`Falha ao enviar ${bucket}/${path}: ${error.message}`);
}

// Variantes WebP de uma imagem de projeto. Idempotente: se as variantes já existem, não refaz.
export async function processImage(db, { imageId }, log) {
  const image = unwrap(await db.from("project_images").select("id,project_id,storage_path,variants").eq("id", imageId).maybeSingle());
  if (!image) return "missing";
  if (image.variants && Object.keys(image.variants).length) return "already";
  const variants = await makeImageVariants(await download(db, MEDIA_BUCKET, image.storage_path));
  const paths = {};
  for (const [width, buffer] of Object.entries(variants)) {
    paths[width] = variantPath(image.project_id, image.id, width);
    await upload(db, MEDIA_BUCKET, paths[width], buffer, "image/webp");
  }
  unwrap(await db.from("project_images").update({ variants: paths }).eq("id", image.id));
  log.info({ imageId, variants: Object.keys(paths) }, "variantes geradas");
  return "done";
}

// Antivírus de um arquivo restrito. Sem ClamAV configurado, o arquivo continua "pending"
// (download bloqueado) e será escaneado pelo script de reprocessamento quando houver ClamAV.
export async function scanFile(db, { fileId }, log, { scanner = scanBuffer, host = config.clamavHost, port = config.clamavPort } = {}) {
  const file = unwrap(await db.from("project_restricted_files").select("id,project_id,storage_path,scan_status").eq("id", fileId).maybeSingle());
  if (!file) return "missing";
  if (file.scan_status !== "pending") return "already";
  if (!host) {
    log.warn({ fileId }, "CLAMAV_HOST ausente: arquivo continua bloqueado aguardando verificação");
    return "no-scanner";
  }
  const result = await scanner(await download(db, FILES_BUCKET, file.storage_path), { host, port });
  const status = result.clean ? "clean" : "infected";
  unwrap(await db.from("project_restricted_files").update({ scan_status: status, scanned_at: new Date().toISOString() }).eq("id", file.id));
  if (!result.clean) log.warn({ fileId, signature: result.signature }, "arquivo infectado bloqueado");
  return status;
}

// Avatar: gera a versão de 256 px, aponta o perfil para ela e apaga o original.
export async function processAvatar(db, { userId, storagePath }, eventId, log) {
  if (!storagePath.startsWith(`${userId}/`)) return "ignored";
  const profile = unwrap(await db.from("profiles").select("id,avatar_path").eq("id", userId).maybeSingle());
  // O usuário já trocou ou removeu a foto depois deste evento: nada a fazer.
  if (!profile || profile.avatar_path !== storagePath) return "stale";
  const finalPath = `${userId}/avatar-256-${eventId.slice(0, 8)}.webp`;
  await upload(db, AVATARS_BUCKET, finalPath, await makeAvatar(await download(db, AVATARS_BUCKET, storagePath)), "image/webp");
  unwrap(await db.from("profiles").update({ avatar_path: finalPath }).eq("id", userId));
  // Remove o original e versões antigas da pasta do usuário.
  const { data: files } = await db.storage.from(AVATARS_BUCKET).list(userId, { limit: 100 });
  const old = (files || []).map((f) => `${userId}/${f.name}`).filter((path) => path !== finalPath);
  if (old.length) await db.storage.from(AVATARS_BUCKET).remove(old);
  log.info({ userId }, "avatar otimizado");
  return "done";
}

async function listAll(db, bucket, prefix = "") {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw new Error(error.message);
    for (const item of data || []) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) out.push(...await listAll(db, bucket, path)); // pasta
      else out.push({ path, createdAt: Date.parse(item.created_at || item.updated_at || 0) });
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

// Arquivos do Storage sem linha correspondente no banco, com mais de 24 h.
export function findOrphans(objects, referenced, now = Date.now()) {
  return objects.filter((o) => !referenced.has(o.path) && now - o.createdAt > ORPHAN_MIN_AGE_MS).map((o) => o.path);
}

// Limpeza diária. Em simulação (padrão) só lista no log o que seria removido.
export async function cleanupOrphans(db, log, { dryRun = config.mediaCleanupDryRun, now = Date.now(), maxDeletes = 1000 } = {}) {
  const images = unwrap(await db.from("project_images").select("storage_path,variants").limit(100000));
  const files = unwrap(await db.from("project_restricted_files").select("storage_path").limit(100000));
  const avatars = unwrap(await db.from("profiles").select("avatar_path").not("avatar_path", "is", null).limit(100000));
  const refs = {
    [MEDIA_BUCKET]: new Set(images.flatMap((i) => [i.storage_path, ...Object.values(i.variants || {})])),
    [FILES_BUCKET]: new Set(files.map((f) => f.storage_path)),
    [AVATARS_BUCKET]: new Set(avatars.map((a) => a.avatar_path)),
  };
  const report = {};
  for (const [bucket, referenced] of Object.entries(refs)) {
    const orphans = findOrphans(await listAll(db, bucket), referenced, now).slice(0, maxDeletes);
    report[bucket] = orphans.length;
    if (!orphans.length) continue;
    if (dryRun) {
      log.info({ bucket, count: orphans.length, sample: orphans.slice(0, 20) }, "limpeza (simulação): arquivos órfãos encontrados");
    } else {
      for (let i = 0; i < orphans.length; i += 100) await db.storage.from(bucket).remove(orphans.slice(i, i + 100));
      log.info({ bucket, count: orphans.length }, "limpeza: arquivos órfãos removidos");
    }
  }
  return { dryRun, report };
}
