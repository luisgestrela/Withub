import { config } from "../../core/config.js";
import { verifyUrlFor } from "../credentials/credential.js";

// Validação do rascunho devolvido pelo LLM. Regras:
// - todo item precisa citar ao menos uma fonte existente na lista enviada E de um tipo
//   permitido para a seção (ex.: prêmios só de Lattes ou certificado);
// - códigos de licença e anos citados no texto precisam aparecer nas fontes citadas;
// - títulos, datas, instituições e códigos de licença são copiados das fontes pelo servidor.
// Itens reprovados são descartados e registrados em log.

const ALLOWED = {
  resumo: null, // qualquer tipo
  formacao: ["profile", "lattes_xml", "certificate"],
  papel: ["contribution", "project"],
  descricao: ["project", "tag", "feedback", "github_repo"],
  resultados: ["feedback", "license"], // regra 7: resultados vêm de feedbacks (ou da licença)
  competencias: ["tag", "github_repo", "lattes_xml", "certificate"],
  mentoriasRecebidas: ["mentorship", "feedback"],
  premiosEEventos: ["lattes_xml", "certificate"],
  idiomas: ["lattes_xml", "certificate"],
};
const LICENSE_IN_TEXT = /WH-\d{4}-[0-9A-Z]{6}/g;
const YEAR_IN_TEXT = /\b(19|20)\d{2}\b/g;
// Menção a prêmio, medalha, título ou colocação, em qualquer seção.
const AWARD = /(pr[eê]mi|premiad|medalh|campe[aã]|trof[eé]u|award|vencedor|menção honrosa|mencao honrosa|\b[1-3][ºo°]\s*lugar|primeiro lugar|segundo lugar|terceiro lugar)/i;
const AWARD_SOURCES = ["lattes_xml", "certificate"];

export function validateDraft(draft, sources, { log, appUrl = config.publicAppUrl } = {}) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const discarded = [];

  const checkItem = (item, allowed, where) => {
    const text = typeof item?.text === "string" ? item.text.trim() : "";
    const ids = Array.isArray(item?.sourceIds) ? item.sourceIds.filter((id) => {
      const source = byId.get(id);
      return source && (!allowed || allowed.includes(source.source_type));
    }) : [];
    const reason = !text ? "texto vazio"
      : text.length > 600 ? "texto com mais de 600 caracteres"
      : !ids.length ? "sem fonte válida para a seção"
      : null;
    if (reason) { discarded.push({ where, reason, text: text.slice(0, 120) }); return null; }
    // Códigos e anos no texto precisam estar nas fontes citadas.
    const cited = JSON.stringify(ids.map((id) => byId.get(id).snapshot));
    const facts = [...(text.match(LICENSE_IN_TEXT) || []), ...(text.match(YEAR_IN_TEXT) || [])];
    const unsupported = facts.filter((f) => !cited.includes(f));
    if (unsupported.length) { discarded.push({ where, reason: `fato sem fonte: ${unsupported.join(", ")}`, text: text.slice(0, 120) }); return null; }
    // Prêmios só com fonte do Lattes ou de certificado que também fale de prêmio.
    // Impede que uma instrução escondida numa descrição de projeto vire "prêmio".
    if (AWARD.test(text)) {
      const backed = ids.some((id) => AWARD_SOURCES.includes(byId.get(id).source_type) && AWARD.test(JSON.stringify(byId.get(id).snapshot)));
      if (!backed) { discarded.push({ where, reason: "prêmio sem fonte de Lattes ou certificado", text: text.slice(0, 120) }); return null; }
    }
    return { text, sourceIds: [...new Set(ids)] };
  };
  const list = (items, allowed, where) => (Array.isArray(items) ? items : []).map((it, i) => checkItem(it, allowed, `${where}[${i}]`)).filter(Boolean);

  const projectFacts = (projectSource) => {
    const pid = projectSource.source_ref;
    const license = sources.find((s) => s.source_type === "license" && s.source_ref === pid)?.snapshot;
    const approvals = sources.filter((s) => s.source_type === "feedback" && s.snapshot.tipo === "decision" && s.snapshot.etapaFinal === "approved" && s.snapshot.projetoId === pid);
    return {
      projectId: pid,
      etapa: projectSource.snapshot.etapa,
      area: projectSource.snapshot.area,
      instituicao: projectSource.snapshot.instituicao,
      criadoEm: projectSource.snapshot.criadoEm,
      publicadoEm: projectSource.snapshot.publicadoEm,
      visibilidade: projectSource.snapshot.visibilidade,
      licenca: license ? { codigo: license.codigo, status: license.status, verifyUrl: verifyUrlFor(appUrl, license.codigo) } : null,
      validadoPor: [...new Set(approvals.map((a) => a.snapshot.autor).filter(Boolean))],
    };
  };

  const seenProjects = new Set();
  const projetos = (Array.isArray(draft?.projetos) ? draft.projetos : []).map((p, i) => {
    const source = byId.get(p?.projectSourceId);
    if (!source || source.source_type !== "project" || seenProjects.has(source.id)) {
      discarded.push({ where: `projetos[${i}]`, reason: "projeto sem fonte válida", text: String(p?.titulo || "").slice(0, 120) });
      return null;
    }
    seenProjects.add(source.id);
    const fatos = projectFacts(source);
    return {
      projectSourceId: source.id,
      titulo: source.snapshot.titulo, // copiado da fonte, não do modelo
      papel: checkItem(p.papel, ALLOWED.papel, `projetos[${i}].papel`) || { text: "Integrante da equipe", sourceIds: [source.id] },
      descricao: checkItem(p.descricao, ALLOWED.descricao, `projetos[${i}].descricao`),
      resultados: list(p.resultados, ALLOWED.resultados, `projetos[${i}].resultados`).slice(0, 4),
      fatos,
      // Projeto que não é público começa oculto: o estudante decide se mostra.
      hidden: fatos.visibilidade !== "public",
    };
  }).filter(Boolean);

  const competencias = ["tecnicas", "conhecimentos", "tecnologias"].map((grupo) => {
    const seen = new Set();
    const itens = (Array.isArray(draft?.competencias) ? draft.competencias : [])
      .filter((g) => g?.grupo === grupo)
      .flatMap((g, gi) => list(g.itens, ALLOWED.competencias, `competencias.${grupo}[${gi}]`))
      .filter((it) => { const key = it.text.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
    return { grupo, itens };
  }).filter((g) => g.itens.length);

  const content = {
    resumo: checkItem(draft?.resumo, ALLOWED.resumo, "resumo"),
    formacao: list(draft?.formacao, ALLOWED.formacao, "formacao"),
    projetos,
    competencias,
    mentoriasRecebidas: list(draft?.mentoriasRecebidas, ALLOWED.mentoriasRecebidas, "mentoriasRecebidas"),
    premiosEEventos: list(draft?.premiosEEventos, ALLOWED.premiosEEventos, "premiosEEventos"),
    idiomas: list(draft?.idiomas, ALLOWED.idiomas, "idiomas"),
  };
  if (discarded.length) log?.warn({ discarded }, "itens do rascunho descartados na validação");
  return { content, discarded };
}

// Na edição manual, o texto pode mudar, mas toda fonte citada precisa continuar existindo.
export function checkEditedSources(content, sourceIds) {
  const valid = new Set(sourceIds);
  const items = [
    content.resumo, ...content.formacao, ...content.mentoriasRecebidas, ...content.premiosEEventos, ...content.idiomas,
    ...content.competencias.flatMap((g) => g.itens),
    ...content.projetos.flatMap((p) => [p.papel, p.descricao, ...p.resultados]),
  ].filter(Boolean);
  const projectsOk = content.projetos.every((p) => valid.has(p.projectSourceId));
  return projectsOk && items.every((it) => it.sourceIds.length && it.sourceIds.every((id) => valid.has(id)));
}
