import { createHash } from "node:crypto";

export const STEAM_LABELS = {
  science: "Ciências", technology: "Tecnologia", engineering: "Engenharia", arts: "Artes", mathematics: "Matemática",
};

const clean = (value, max) => String(value || "").replace(/\s+/g, " ").trim().slice(0, max);

// Texto do projeto para o embedding: título + descrição + tags (+ área STEAM).
export function projectEmbeddingText({ title, description, category, tags = [] }) {
  return [
    `Projeto STEAM na área de ${STEAM_LABELS[category] || category}.`,
    `Título: ${clean(title, 240)}`,
    `Descrição: ${clean(description, 6000)}`,
    tags.length ? `Tags: ${tags.map((t) => clean(t, 80)).join(", ")}` : "",
  ].filter(Boolean).join("\n");
}

// Texto do mentor: cargo + especialidades + bio + áreas STEAM.
export function mentorEmbeddingText({ position, specialties = [], bio, steam_areas: areas = [] }) {
  return [
    `Mentor(a): ${clean(position, 120)}.`,
    `Especialidades: ${specialties.map((s) => clean(s, 80)).join(", ")}`,
    areas.length ? `Áreas STEAM: ${areas.map((a) => STEAM_LABELS[a] || a).join(", ")}` : "",
    bio ? `Bio: ${clean(bio, 600)}` : "",
  ].filter(Boolean).join("\n");
}

export const contentHash = (text) => createHash("sha256").update(text).digest("hex");

// Normaliza para comparar termos: minúsculas, sem acentos e sem pontuação.
export const normalizeTerm = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim();

const words = (value) => new Set(normalizeTerm(value).split(" ").filter((w) => w.length >= 4));

// Uma tag e uma especialidade "batem" quando são iguais, uma contém a outra
// ou compartilham uma palavra significativa (4+ letras), ex.: "Robótica" × "Robótica educacional".
function related(tag, specialty) {
  const a = normalizeTerm(tag), b = normalizeTerm(specialty);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const wa = words(a);
  return [...words(b)].some((w) => wa.has(w));
}

// Motivo da sugestão: termos em comum entre as tags do projeto e as especialidades do mentor,
// mais a área STEAM quando coincide.
export function suggestionReason({ tags = [], category }, { specialties = [], steamAreas = [] }) {
  const common = [];
  for (const specialty of specialties) {
    const tagHits = tags.filter((tag) => related(tag, specialty));
    if (tagHits.length) common.push({ specialty, tags: tagHits });
  }
  const sameArea = steamAreas.includes(category);
  const parts = [];
  if (common.length) parts.push(`Especialidades em comum com o projeto: ${common.map((c) => c.specialty).join(", ")}.`);
  if (sameArea) parts.push(`Atua na mesma área STEAM (${STEAM_LABELS[category] || category}).`);
  if (!parts.length) parts.push("Perfil semelhante à descrição do projeto.");
  return { commonTerms: common, sameArea, text: parts.join(" ") };
}
