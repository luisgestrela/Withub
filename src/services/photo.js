import { validateFile } from "./api.js";

// Valida a foto e devolve um endereço local (blob:) para mostrar a prévia.
// Nada é salvo como dataURL: no envio, o arquivo original sobe para o bucket de avatares
// e o worker gera a versão WebP de 256 px.
export function readPhoto(file) {
  const invalid = validateFile("image", file);
  if (invalid) return Promise.reject(new Error(invalid));
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(url);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("A imagem selecionada é inválida.")); };
    img.src = url;
  });
}
