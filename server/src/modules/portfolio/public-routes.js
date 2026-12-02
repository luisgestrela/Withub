import { Router } from "express";
import { asyncRoute, HttpError, validate } from "../../core/errors.js";
import { admin } from "../../core/supabase.js";
import { logger } from "../../core/logger.js";
import { slugParams } from "./schema.js";
import { loadPublishedPortfolio } from "./public.js";
import { RENDERS_BUCKET } from "./service.js";
import { renderPortfolioPdf } from "./render/pdf.js";
import { renderOgImage } from "./render/og.js";

const notFound = () => new HttpError(404, "Portfólio não encontrado ou não publicado.");
const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Arquivo gerado por versão: lê do Storage; se não existe, gera e guarda (cache por versão).
async function cachedRender(db, path, contentType, render) {
  const { data } = await db.storage.from(RENDERS_BUCKET).download(path);
  if (data) return Buffer.from(await data.arrayBuffer());
  const buffer = await render();
  const { error } = await db.storage.from(RENDERS_BUCKET).upload(path, buffer, { contentType, upsert: true });
  if (error) logger.warn({ path, err: error.message }, "não foi possível guardar o arquivo gerado");
  return buffer;
}

// Rotas públicas, sem login: versão publicada em JSON, PDF e imagem de compartilhamento.
export function portfolioPublicRouter({ db = admin, renderPdf = renderPortfolioPdf, renderOg = renderOgImage } = {}) {
  const router = Router();
  const load = async (slug) => (await loadPublishedPortfolio(db, slug)) || Promise.reject(notFound());
  // "link": acessível por quem tem o endereço, mas fora dos buscadores. Arquivos podem ser
  // abertos a partir do site (outra origem), por isso o Cross-Origin-Resource-Policy aberto.
  const robots = (res, data) => {
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    if (data.visibility === "link") res.set("X-Robots-Tag", "noindex");
  };

  router.get("/p/:slug", validate({ params: slugParams }), asyncRoute(async (req, res) => {
    const data = await load(req.valid.params.slug);
    robots(res, data);
    res.set("Cache-Control", "public, max-age=60");
    const { portfolioId, ...publicData } = data;
    void portfolioId;
    res.json(publicData);
  }));

  router.get("/p/:slug/pdf", validate({ params: slugParams }), asyncRoute(async (req, res) => {
    const data = await load(req.valid.params.slug);
    const pdf = await cachedRender(db, `${data.portfolioId}/${data.versionId}.pdf`, "application/pdf", () => renderPdf(data));
    robots(res, data);
    res.set("Content-Type", "application/pdf");
    res.set("Content-Disposition", `inline; filename="portfolio-${data.slug}.pdf"`);
    res.set("Cache-Control", "public, max-age=3600");
    res.send(pdf);
  }));

  router.get("/p/:slug/og.png", validate({ params: slugParams }), asyncRoute(async (req, res) => {
    const data = await load(req.valid.params.slug);
    const png = await cachedRender(db, `${data.portfolioId}/${data.versionId}-og.png`, "image/png", () => renderOg(data));
    robots(res, data);
    res.set("Content-Type", "image/png");
    res.set("Cache-Control", "public, max-age=86400");
    res.send(png);
  }));

  return router;
}

// GET /share/p/:slug: link para compartilhar. Devolve HTML com Open Graph e JSON-LD
// (lidos pelas redes sociais e buscadores) e leva a pessoa para a página do portfólio.
export function shareRouter({ db = admin } = {}) {
  const router = Router();
  router.get("/share/p/:slug", validate({ params: slugParams }), asyncRoute(async (req, res) => {
    const data = await loadPublishedPortfolio(db, req.valid.params.slug);
    if (!data) throw notFound();
    const title = `${data.owner.name} · Portfólio acadêmico no WitHub`;
    const description = data.content?.resumo?.text || `Projetos STEAM de ${data.owner.name} avaliados por mentores no WitHub.`;
    const jsonLd = JSON.stringify(data.jsonLd).replace(/</g, "\\u003c");
    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Cache-Control", "public, max-age=300");
    if (data.visibility === "link") res.set("X-Robots-Tag", "noindex");
    res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src *; script-src 'none'");
    res.send(`<!doctype html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description.slice(0, 200))}">
${data.visibility === "link" ? '<meta name="robots" content="noindex">' : ""}
<link rel="canonical" href="${esc(data.pageUrl)}">
<meta property="og:type" content="profile"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description.slice(0, 200))}">
<meta property="og:url" content="${esc(data.pageUrl)}"><meta property="og:image" content="${esc(data.ogImageUrl)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url=${esc(data.pageUrl)}">
<script type="application/ld+json">${jsonLd}</script>
</head><body style="font-family:sans-serif;background:#F6F7F9;color:#0D1117">
<p>Abrindo o portfólio de ${esc(data.owner.name)}… <a href="${esc(data.pageUrl)}">Clique aqui se não abrir.</a></p>
</body></html>`);
  }));
  return router;
}

