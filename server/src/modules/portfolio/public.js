import { unwrap } from "../../core/errors.js";
import { config } from "../../core/config.js";
import { buildJsonLd } from "./render/jsonld.js";

// Tira itens ocultos pelo estudante e projetos ocultos antes de mostrar publicamente.
export function visibleContent(content) {
  if (!content) return null;
  // Na versão pública não vão os ids das fontes (só o texto).
  const keep = (items) => (items || []).filter((it) => it && !it.hidden).map(({ text }) => ({ text }));
  return {
    resumo: content.resumo && !content.resumo.hidden ? { text: content.resumo.text } : null,
    formacao: keep(content.formacao),
    projetos: (content.projetos || []).filter((p) => !p.hidden).map((p) => ({
      titulo: p.titulo,
      papel: p.papel && !p.papel.hidden ? p.papel.text : null,
      descricao: p.descricao && !p.descricao.hidden ? p.descricao.text : null,
      resultados: keep(p.resultados).map((r) => r.text),
      fatos: p.fatos ? {
        projectId: p.fatos.projectId, area: p.fatos.area, etapa: p.fatos.etapa, instituicao: p.fatos.instituicao,
        publicadoEm: p.fatos.publicadoEm, licenca: p.fatos.licenca, validadoPor: p.fatos.validadoPor || [],
      } : null,
    })),
    competencias: (content.competencias || []).map((g) => ({ grupo: g.grupo, itens: keep(g.itens).map((i) => i.text) })).filter((g) => g.itens.length),
    mentoriasRecebidas: keep(content.mentoriasRecebidas).map((i) => i.text),
    premiosEEventos: keep(content.premiosEEventos).map((i) => i.text),
    idiomas: keep(content.idiomas).map((i) => i.text),
  };
}

// Versão publicada de um portfólio "link" ou "public". Leitura com a chave administrativa,
// mas só depois de conferir slug, visibilidade e versão publicada; devolve só campos públicos.
export async function loadPublishedPortfolio(db, slug) {
  const portfolio = unwrap(await db.from("portfolios").select("id,owner_id,slug,visibility,published_version_id").eq("slug", slug).maybeSingle());
  if (!portfolio || !["link", "public"].includes(portfolio.visibility) || !portfolio.published_version_id) return null;
  const [version, owner, endorsements] = await Promise.all([
    db.from("portfolio_versions").select("id,status,content,published_at").eq("id", portfolio.published_version_id).maybeSingle().then(unwrap),
    db.from("profiles").select("full_name,institution,course").eq("id", portfolio.owner_id).maybeSingle().then(unwrap),
    db.from("portfolio_endorsements").select("project_id,mentor_id,note,created_at").eq("portfolio_id", portfolio.id).limit(200).then(unwrap),
  ]);
  if (!version || version.status !== "published") return null;
  const mentorIds = [...new Set(endorsements.map((e) => e.mentor_id))];
  const mentors = mentorIds.length ? unwrap(await db.from("profiles").select("id,full_name").in("id", mentorIds)) : [];
  const content = visibleContent(version.content);
  const data = {
    slug: portfolio.slug,
    visibility: portfolio.visibility,
    versionId: version.id,
    portfolioId: portfolio.id,
    owner: { name: owner?.full_name || "Estudante", institution: owner?.institution || null, course: owner?.course || null },
    publishedAt: version.published_at,
    content,
    endorsements: endorsements.map((e) => ({ projectId: e.project_id, mentor: mentors.find((m) => m.id === e.mentor_id)?.full_name || "Mentor", note: e.note, at: e.created_at })),
    pageUrl: `${config.publicAppUrl}/p/${portfolio.slug}`,
    shareUrl: `${config.publicApiUrl}/share/p/${portfolio.slug}`,
    pdfUrl: `${config.publicApiUrl}/api/v1/p/${portfolio.slug}/pdf`,
    ogImageUrl: `${config.publicApiUrl}/api/v1/p/${portfolio.slug}/og.png`,
  };
  data.jsonLd = buildJsonLd(data);
  return data;
}
