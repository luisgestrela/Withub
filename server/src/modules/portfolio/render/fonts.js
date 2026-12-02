import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Fonte Inter do pacote @fontsource/inter (WOFF, aceito pelo Satori e pelo react-pdf).
const require = createRequire(import.meta.url);
export const fontPath = (weight) => require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`);

let cache;
export function interFonts() {
  cache ||= [400, 700].map((weight) => ({ name: "Inter", weight, style: "normal", data: readFileSync(fontPath(weight)) }));
  return cache;
}
