import { XMLParser } from "fast-xml-parser";

export const LATTES_MAX_BYTES = 2 * 1024 * 1024;

// XML exportado do Currículo Lattes. Lê só formação, produções, prêmios e idiomas.
// Entidades e DTD não são processados (sem XXE nem expansão de entidades).
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  processEntities: false,
  allowBooleanAttributes: true,
  parseTagValue: false,
  parseAttributeValue: false,
});

const asArray = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k]).map((k) => [k, String(obj[k]).slice(0, 300)]));

export function parseLattes(xml) {
  if (Buffer.byteLength(xml) > LATTES_MAX_BYTES) throw new Error("O XML do Lattes passa de 2 MB.");
  if (/<!ENTITY/i.test(xml)) throw new Error("XML com entidades não é aceito.");
  let doc;
  try { doc = parser.parse(xml); } catch { throw new Error("Não foi possível ler o XML do Lattes."); }
  const cv = doc?.["CURRICULO-VITAE"];
  if (!cv) throw new Error("O arquivo não parece um XML exportado do Lattes.");
  const general = cv["DADOS-GERAIS"] || {};
  const items = [];

  // Formação acadêmica (graduação, mestrado, doutorado, técnico...)
  const formacao = general["FORMACAO-ACADEMICA-TITULACAO"] || {};
  for (const [level, value] of Object.entries(formacao)) {
    for (const entry of asArray(value)) {
      items.push({ ref: `formacao:${level}:${entry["SEQUENCIA-FORMACAO"] || items.length}`, snapshot: {
        tipo: "formacao", nivel: level.toLowerCase(),
        ...pick(entry, ["NOME-INSTITUICAO", "NOME-CURSO", "ANO-DE-INICIO", "ANO-DE-CONCLUSAO", "STATUS-DO-CURSO", "TITULO-DO-TRABALHO-DE-CONCLUSAO-DE-CURSO"]),
      } });
    }
  }
  // Prêmios e títulos
  for (const entry of asArray(general["PREMIOS-TITULOS"]?.["PREMIO-TITULO"])) {
    items.push({ ref: `premio:${entry["SEQUENCIA-PRODUCAO"] || items.length}`, snapshot: {
      tipo: "premio", ...pick(entry, ["NOME-DO-PREMIO-OU-TITULO", "NOME-DA-ENTIDADE-PROMOTORA", "ANO-DA-PREMIACAO"]),
    } });
  }
  // Idiomas
  for (const entry of asArray(general["IDIOMAS"]?.["IDIOMA"])) {
    items.push({ ref: `idioma:${entry["IDIOMA"] || items.length}`, snapshot: {
      tipo: "idioma", ...pick(entry, ["DESCRICAO-DO-IDIOMA", "PROFICIENCIA-DE-LEITURA", "PROFICIENCIA-DE-FALA", "PROFICIENCIA-DE-ESCRITA", "PROFICIENCIA-DE-COMPREENSAO"]),
    } });
  }
  // Produções bibliográficas (artigos, trabalhos em eventos, livros) — só os dados básicos
  const bib = cv["PRODUCAO-BIBLIOGRAFICA"] || {};
  const productions = [
    ...asArray(bib["ARTIGOS-PUBLICADOS"]?.["ARTIGO-PUBLICADO"]).map((a) => ({ a, basic: a["DADOS-BASICOS-DO-ARTIGO"], det: a["DETALHAMENTO-DO-ARTIGO"], kind: "artigo" })),
    ...asArray(bib["TRABALHOS-EM-EVENTOS"]?.["TRABALHO-EM-EVENTOS"]).map((a) => ({ a, basic: a["DADOS-BASICOS-DO-TRABALHO"], det: a["DETALHAMENTO-DO-TRABALHO"], kind: "trabalho_em_evento" })),
  ];
  for (const { a, basic, det, kind } of productions.slice(0, 100)) {
    items.push({ ref: `producao:${kind}:${a["SEQUENCIA-PRODUCAO"] || items.length}`, snapshot: {
      tipo: "producao", categoria: kind,
      ...pick(basic, ["TITULO-DO-ARTIGO", "TITULO-DO-TRABALHO", "ANO-DO-ARTIGO", "ANO-DO-TRABALHO"]),
      ...pick(det, ["TITULO-DO-PERIODICO-OU-REVISTA", "NOME-DO-EVENTO"]),
    } });
  }
  return items.slice(0, 300);
}
