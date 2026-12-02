import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { interFonts } from "./fonts.js";

// Imagem de compartilhamento 1200×630 (Open Graph), em cores sólidas da marca.
const h = (type, style, children) => ({ type, props: { style, children } });

export function ogTree(data) {
  const projects = (data.content?.projetos || []).slice(0, 3).map((p) => p.titulo);
  const subtitle = [data.owner.course, data.owner.institution].filter(Boolean).join(" · ");
  // Caixa interna com tamanho fixo e margem (o padding do contêiner externo não é descontado da área).
  const inner = (children) => h("div", {
    width: 1056, height: 486, margin: 72, display: "flex", flexDirection: "column", justifyContent: "space-between",
  }, children);
  const tree = h("div", { width: 1200, height: 630, display: "flex", backgroundColor: "#003C5F", color: "#FFFFFF", fontFamily: "Inter" }, [inner([
    h("div", { display: "flex", fontSize: 30, fontWeight: 700, color: "#FFFFFF" }, "WitHub · Portfólio acadêmico"),
    h("div", { display: "flex", flexDirection: "column" }, [
      h("div", { display: "flex", fontSize: 72, fontWeight: 700, lineHeight: 1.1 }, data.owner.name),
      subtitle ? h("div", { display: "flex", fontSize: 32, marginTop: 16, color: "#D7DCE3" }, subtitle) : h("div", { display: "flex" }, ""),
    ]),
    h("div", { display: "flex", flexDirection: "column", borderTop: "4px solid #0B5FFF", paddingTop: 24 },
      projects.length
        ? projects.map((t) => h("div", { display: "flex", fontSize: 28, marginTop: 6 }, `• ${t.length > 70 ? `${t.slice(0, 70)}…` : t}`))
        : [h("div", { display: "flex", fontSize: 28 }, "Projetos STEAM avaliados por mentores")]),
  ])]);
  return tree;
}

export async function renderOgImage(data) {
  const svg = await satori(ogTree(data), { width: 1200, height: 630, fonts: interFonts() });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng();
}
