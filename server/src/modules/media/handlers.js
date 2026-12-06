import { admin } from "../../core/supabase.js";
import { cleanupOrphans, processAvatar, processImage, scanFile } from "./service.js";

// Handlers do worker para o módulo de mídia. Todos são idempotentes.
export function mediaHandlers({ db = admin } = {}) {
  return {
    "media.image_uploaded": (event, { log }) => processImage(db, event.payload, log),
    "media.file_uploaded": (event, { log }) => scanFile(db, event.payload, log),
    "media.avatar_uploaded": (event, { log }) => processAvatar(db, event.payload, event.id, log),
    "media.cleanup": (_event, { log }) => cleanupOrphans(db, log),
  };
}
