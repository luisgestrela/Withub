import { PDFParse } from "pdf-parse";

export const CERTIFICATE_MAX_BYTES = 5 * 1024 * 1024;

// Texto de um certificado em PDF. O texto vira uma fonte (dados, não instruções):
// a regra 8 do prompt e a validação por fontes impedem que ele mande no modelo.
export async function extractCertificate(buffer, filename = "certificado.pdf") {
  if (buffer.length > CERTIFICATE_MAX_BYTES) throw new Error("O certificado passa de 5 MB.");
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("O arquivo não é um PDF.");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const { text } = await parser.getText({ first: 3 });
    const clean = (text || "").replace(/\s+/g, " ").trim().slice(0, 3000);
    if (!clean) throw new Error("Não foi possível ler texto neste PDF (pode ser uma imagem escaneada).");
    return { ref: `certificado:${filename}`.slice(0, 200), snapshot: { tipo: "certificado", arquivo: filename.slice(0, 120), texto: clean } };
  } finally {
    await parser.destroy();
  }
}
