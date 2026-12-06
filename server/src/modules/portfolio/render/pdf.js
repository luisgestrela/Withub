import { createElement as h } from "react";
import { Document, Font, Image, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { fontPath } from "./fonts.js";

// PDF do portfólio (estilo Lattes): seções em ordem, selo de validação e QR codes
// de verificação das licenças e do próprio portfólio. Cores sólidas da marca.
Font.register({ family: "Inter", fonts: [{ src: fontPath(400) }, { src: fontPath(700), fontWeight: 700 }] });
Font.registerHyphenationCallback((word) => [word]);

const s = StyleSheet.create({
  page: { padding: 40, fontFamily: "Inter", fontSize: 10, color: "#0D1117", lineHeight: 1.4 },
  header: { borderBottom: "3pt solid #003C5F", paddingBottom: 10, marginBottom: 14, flexDirection: "row", justifyContent: "space-between" },
  name: { fontSize: 22, fontWeight: 700, color: "#003C5F", lineHeight: 1.2, marginBottom: 4 },
  muted: { color: "#57606A" },
  h2: { fontSize: 12, fontWeight: 700, color: "#003C5F", marginTop: 14, marginBottom: 6, textTransform: "uppercase" },
  item: { marginBottom: 4 },
  project: { marginBottom: 10, padding: 8, border: "1pt solid #E9ECF1", borderRadius: 4 },
  projectTitle: { fontSize: 11, fontWeight: 700 },
  badge: { color: "#0B5FFF", fontWeight: 700, fontSize: 9, marginTop: 3 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  qr: { width: 58, height: 58 },
  footer: { position: "absolute", bottom: 24, left: 40, right: 40, fontSize: 8, color: "#57606A", textAlign: "center" },
});

const qr = (url) => QRCode.toDataURL(url, { margin: 0, width: 240, color: { dark: "#003C5F", light: "#FFFFFF" } });
const list = (title, items) => (items?.length ? [h(Text, { key: `${title}-h`, style: s.h2 }, title), ...items.map((t, i) => h(Text, { key: `${title}-${i}`, style: s.item }, `• ${t}`))] : []);
const GROUPS = { tecnicas: "Técnicas", conhecimentos: "Conhecimentos", tecnologias: "Tecnologias" };

export async function renderPortfolioPdf(data) {
  const c = data.content || {};
  const portfolioQr = await qr(data.pageUrl);
  const projectQrs = await Promise.all((c.projetos || []).map((p) => (p.fatos?.licenca?.verifyUrl ? qr(p.fatos.licenca.verifyUrl) : null)));
  const endorsementsOf = (projectId) => data.endorsements.filter((e) => e.projectId === projectId);

  const doc = h(Document, { title: `Portfólio · ${data.owner.name}`, author: data.owner.name, language: "pt-BR" },
    h(Page, { size: "A4", style: s.page },
      h(View, { style: s.header },
        h(View, null,
          h(Text, { style: s.name }, data.owner.name),
          h(Text, { style: s.muted }, [data.owner.course, data.owner.institution].filter(Boolean).join(" · ")),
          h(Link, { src: data.pageUrl, style: { fontSize: 9, color: "#0B5FFF", marginTop: 4 } }, data.pageUrl)),
        h(Image, { src: portfolioQr, style: s.qr })),
      c.resumo?.text ? [h(Text, { key: "rh", style: s.h2 }, "Resumo"), h(Text, { key: "r" }, c.resumo.text)] : null,
      ...list("Formação", (c.formacao || []).map((i) => i.text)),
      (c.projetos || []).length ? h(Text, { style: s.h2 }, "Projetos") : null,
      ...(c.projetos || []).map((p, i) => h(View, { key: `p${i}`, style: s.project, wrap: false },
        h(View, { style: s.row },
          h(View, { style: { flex: 1, paddingRight: 8 } },
            h(Text, { style: s.projectTitle }, p.titulo),
            p.papel ? h(Text, null, `Papel: ${p.papel}`) : null,
            p.descricao ? h(Text, null, p.descricao) : null,
            ...(p.resultados || []).map((r, j) => h(Text, { key: j }, `• ${r}`)),
            p.fatos?.validadoPor?.length ? h(Text, { style: s.badge }, `Validado por ${p.fatos.validadoPor.join(", ")}`) : null,
            ...endorsementsOf(p.fatos?.projectId).filter((e) => e.note).map((e, j) => h(Text, { key: `e${j}`, style: s.muted }, `“${e.note}” (${e.mentor})`)),
            p.fatos?.licenca ? h(Text, { style: s.muted }, `Licença ${p.fatos.licenca.codigo} · ${p.fatos.licenca.verifyUrl}`) : null),
          projectQrs[i] ? h(Image, { src: projectQrs[i], style: s.qr }) : null))),
      ...(c.competencias || []).flatMap((g) => list(`Competências · ${GROUPS[g.grupo] || g.grupo}`, g.itens)),
      ...list("Mentorias recebidas", c.mentoriasRecebidas),
      ...list("Prêmios e eventos", c.premiosEEventos),
      ...list("Idiomas", c.idiomas),
      h(Text, { style: s.footer, fixed: true }, `Gerado no WitHub a partir de dados da plataforma · publicado em ${new Date(data.publishedAt).toLocaleDateString("pt-BR")}`)));
  return renderToBuffer(doc);
}
