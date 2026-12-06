import { unwrap } from "./errors.js";

export const MEDIA_BUCKET = "withub-project-media";
export const VARIANT_WIDTHS = [320, 768, 1280];

// Assina, em uma única chamada, as imagens de uma lista de projetos.
// Usa as variantes WebP (320 e 768 px) quando já existem; enquanto o worker não as
// gerou, cai no original. Devolve, por projeto, a lista de URLs principais (768 px)
// e as variantes para o srcset.
export async function signProjectImages(storageClient, imageRows) {
  const paths = new Set();
  for (const row of imageRows) {
    const variants = row.variants || {};
    if (variants["768"] || variants["320"]) {
      if (variants["320"]) paths.add(variants["320"]);
      if (variants["768"]) paths.add(variants["768"]);
    } else {
      paths.add(row.storage_path);
    }
  }
  const signed = paths.size
    ? unwrap(await storageClient.from(MEDIA_BUCKET).createSignedUrls([...paths], 3600))
    : [];
  const urlByPath = new Map(signed.map((item) => [item.path, item.signedUrl]));

  const byProject = {};
  for (const row of imageRows) {
    const variants = row.variants || {};
    const small = variants["320"] ? urlByPath.get(variants["320"]) : null;
    const medium = variants["768"] ? urlByPath.get(variants["768"]) : null;
    const main = medium || small || urlByPath.get(row.storage_path) || null;
    const entry = byProject[row.project_id] ||= { urls: [], variants: [] };
    entry.urls[row.sort_order] = main;
    entry.variants[row.sort_order] = { 320: small, 768: medium, webp: Boolean(small || medium) };
  }
  for (const entry of Object.values(byProject)) {
    entry.urls = entry.urls.filter((url) => url !== undefined);
    entry.variants = entry.variants.filter((v) => v !== undefined);
  }
  return byProject;
}
