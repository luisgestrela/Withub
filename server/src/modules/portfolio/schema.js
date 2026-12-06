import { z } from "zod";

export const PROMPT_VERSION = "portfolio-v1";
export const SECTIONS = ["resumo", "formacao", "projetos", "competencias", "mentoriasRecebidas", "premiosEEventos", "idiomas"];
export const SOURCE_TYPES = ["profile", "project", "contribution", "tag", "license", "mentorship", "feedback", "lattes_xml", "github_repo", "certificate"];

// Schema da saída do LLM, como especificado na Fase 3A (validação final no servidor).
export const Item = z.object({
  text: z.string().max(600),
  sourceIds: z.array(z.string().uuid()).min(1),
});
export const PortfolioDraft = z.object({
  resumo: Item,
  formacao: z.array(Item),
  projetos: z.array(z.object({
    projectSourceId: z.string().uuid(),
    titulo: z.string(),
    papel: Item,
    descricao: Item,
    resultados: z.array(Item).max(4),
  })),
  competencias: z.array(z.object({
    grupo: z.enum(["tecnicas", "conhecimentos", "tecnologias"]),
    itens: z.array(Item),
  })),
  mentoriasRecebidas: z.array(Item),
  premiosEEventos: z.array(Item),
  idiomas: z.array(Item),
});

// Mesmo formato, sem limites de tamanho e formato: é o que vai como saída estruturada para o
// modelo (nem todo limite do Zod vira JSON Schema aceito). Os limites são conferidos depois,
// item por item, em validate.js.
const LooseItem = z.object({ text: z.string(), sourceIds: z.array(z.string()) });
export const PortfolioDraftForModel = z.object({
  resumo: LooseItem,
  formacao: z.array(LooseItem),
  projetos: z.array(z.object({
    projectSourceId: z.string(),
    titulo: z.string(),
    papel: LooseItem,
    descricao: LooseItem,
    resultados: z.array(LooseItem),
  })),
  competencias: z.array(z.object({ grupo: z.enum(["tecnicas", "conhecimentos", "tecnologias"]), itens: z.array(LooseItem) })),
  mentoriasRecebidas: z.array(LooseItem),
  premiosEEventos: z.array(LooseItem),
  idiomas: z.array(LooseItem),
});

// ── Entrada das rotas ─────────────────────────────────────────────────
const EditedItem = Item.extend({ hidden: z.boolean().optional() });
export const EditedContent = z.object({
  resumo: EditedItem.nullable(),
  formacao: z.array(EditedItem),
  projetos: z.array(z.object({
    projectSourceId: z.string().uuid(),
    titulo: z.string().max(240),
    papel: EditedItem.nullable(),
    descricao: EditedItem.nullable(),
    resultados: z.array(EditedItem).max(4),
    fatos: z.record(z.string(), z.unknown()).optional(),
    hidden: z.boolean().optional(),
  })).max(100),
  competencias: z.array(z.object({ grupo: z.enum(["tecnicas", "conhecimentos", "tecnologias"]), itens: z.array(EditedItem).max(100) })),
  mentoriasRecebidas: z.array(EditedItem).max(100),
  premiosEEventos: z.array(EditedItem).max(100),
  idiomas: z.array(EditedItem).max(50),
});

export const versionParams = z.object({ id: z.uuid() });
export const portfolioParams = z.object({ id: z.uuid() });
export const slugParams = z.object({ slug: z.string().regex(/^[a-z0-9-]{3,60}$/) });
export const patchVersionBody = z.object({ content: EditedContent });
export const regenerateBody = z.object({ section: z.enum(SECTIONS) });
export const publishBody = z.object({
  visibility: z.enum(["link", "public"]).default("link"),
  slug: z.string().regex(/^[a-z0-9-]{3,60}$/, "Use de 3 a 60 letras minúsculas, números ou hífens.").optional(),
});
export const githubBody = z.object({ username: z.string().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, "Usuário do GitHub inválido.") });
export const endorsementBody = z.object({ projectId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), note: z.string().trim().max(280).optional() });
