import sharp from "sharp";
import { VARIANT_WIDTHS } from "../../core/media-urls.js";

// Processa uma imagem por vez (limite de memória da instância gratuita do Render).
sharp.concurrency(1);
sharp.cache(false);

// Gera as variantes WebP (320, 768 e 1280 px de largura, sem ampliar).
// sharp não copia metadados por padrão: EXIF (inclusive GPS) sai da imagem.
// .rotate() aplica a orientação do EXIF antes de descartá-lo.
export async function makeImageVariants(input, widths = VARIANT_WIDTHS) {
  const out = {};
  for (const width of widths) {
    out[width] = await sharp(input, { failOn: "error" })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  }
  return out;
}

// Avatar quadrado de 256 px em WebP, sem metadados.
export async function makeAvatar(input, size = 256) {
  return sharp(input, { failOn: "error" })
    .rotate()
    .resize({ width: size, height: size, fit: "cover", position: "attention" })
    .webp({ quality: 82 })
    .toBuffer();
}

export const variantPath = (projectId, imageId, width) => `${projectId}/variants/${imageId}-${width}.webp`;
