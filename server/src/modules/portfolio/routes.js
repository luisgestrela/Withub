import express, { Router } from "express";
import { asyncRoute, HttpError, validate } from "../../core/errors.js";
import { admin, forUser } from "../../core/supabase.js";
import {
  acceptAiConsent, deletePortfolio, getOverview, getVersion, importCertificate, importGithub, importLattes,
  publishVersion, regenerateSection, removeImport, requestGeneration, saveEdits,
} from "./service.js";
import { createEndorsement, listEndorsementRequests } from "./endorsements.js";
import { endorsementBody, githubBody, patchVersionBody, portfolioParams, publishBody, regenerateBody, versionParams } from "./schema.js";
import { LATTES_MAX_BYTES } from "./importers/lattes.js";
import { CERTIFICATE_MAX_BYTES } from "./importers/certificate.js";
import { z } from "zod";

// Rotas do estudante (dono) e do mentor. O gateway aplica login e limites antes.
export function portfolioRouter({ db = admin, userDbFor = forUser, fetchImpl } = {}) {
  const router = Router();
  const ctx = (req) => ({ db, userDb: userDbFor(req.user.token), user: req.user });

  router.get("/portfolio", asyncRoute(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json(await getOverview(ctx(req)));
  }));

  router.post("/portfolio/consent", asyncRoute(async (req, res) => {
    await acceptAiConsent(ctx(req));
    res.status(201).json({ ok: true });
  }));

  router.post("/portfolio/generate", asyncRoute(async (req, res) => {
    const result = await requestGeneration(ctx(req));
    res.status(result.reused ? 200 : 202).json(result);
  }));

  router.get("/portfolio/versions/:id", validate({ params: versionParams }), asyncRoute(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json(await getVersion({ ...ctx(req), id: req.valid.params.id }));
  }));

  router.patch("/portfolio/versions/:id", express.json({ limit: "512kb" }), validate({ params: versionParams, body: patchVersionBody }), asyncRoute(async (req, res) => {
    res.json(await saveEdits({ ...ctx(req), id: req.valid.params.id, content: req.valid.body.content }));
  }));

  router.post("/portfolio/versions/:id/regenerate-section", validate({ params: versionParams, body: regenerateBody }), asyncRoute(async (req, res) => {
    res.status(202).json(await regenerateSection({ ...ctx(req), id: req.valid.params.id, section: req.valid.body.section }));
  }));

  router.post("/portfolio/versions/:id/publish", validate({ params: versionParams, body: publishBody }), asyncRoute(async (req, res) => {
    res.json(await publishVersion({ ...ctx(req), id: req.valid.params.id, ...req.valid.body }));
  }));

  // Lattes: o XML vai direto no corpo (application/xml ou text/xml), até 2 MB.
  router.post("/portfolio/import/lattes", express.text({ type: ["application/xml", "text/xml"], limit: LATTES_MAX_BYTES }), asyncRoute(async (req, res) => {
    if (typeof req.body !== "string" || !req.body.trim()) throw new HttpError(400, "Envie o XML exportado do Lattes (Content-Type: application/xml).");
    res.status(201).json(await importLattes({ ...ctx(req), xml: req.body }));
  }));

  router.post("/portfolio/import/github", validate({ body: githubBody }), asyncRoute(async (req, res) => {
    res.status(201).json(await importGithub({ ...ctx(req), username: req.valid.body.username, fetchImpl }));
  }));

  // Certificado: o PDF vai direto no corpo (application/pdf), até 5 MB.
  router.post("/portfolio/import/certificate", express.raw({ type: "application/pdf", limit: CERTIFICATE_MAX_BYTES }), asyncRoute(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, "Envie o certificado em PDF (Content-Type: application/pdf).");
    const filename = String(req.get("x-file-name") || "certificado.pdf").replace(/[^\w.\- À-ú]/g, "").slice(0, 120) || "certificado.pdf";
    res.status(201).json(await importCertificate({ ...ctx(req), buffer: req.body, filename }));
  }));

  router.delete("/portfolio/sources/:id", validate({ params: z.object({ id: z.uuid() }) }), asyncRoute(async (req, res) => {
    await removeImport({ ...ctx(req), sourceId: req.valid.params.id });
    res.status(204).end();
  }));

  // LGPD: exclui o portfólio, todas as versões, fontes, endossos e arquivos gerados.
  router.delete("/portfolio", asyncRoute(async (req, res) => {
    res.json(await deletePortfolio(ctx(req)));
  }));

  // Mentor
  router.post("/portfolio/:id/endorsements", validate({ params: portfolioParams, body: endorsementBody }), asyncRoute(async (req, res) => {
    res.status(201).json(await createEndorsement({ ...ctx(req), portfolioId: req.valid.params.id, ...req.valid.body }));
  }));
  router.get("/mentor/endorsement-requests", asyncRoute(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json(await listEndorsementRequests(ctx(req)));
  }));

  return router;
}
