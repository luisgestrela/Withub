import { randomUUID } from "node:crypto";
import { HttpError, unwrap } from "../../core/errors.js";
import { config } from "../../core/config.js";
import { collectSources, inputHash } from "./collector.js";
import { checkEditedSources } from "./validate.js";
import { assertDailyLimit, startOfDay } from "./limits.js";
import { PROMPT_VERSION } from "./schema.js";
import { parseLattes } from "./importers/lattes.js";
import { fetchGithubRepos } from "./importers/github.js";
import { extractCertificate } from "./importers/certificate.js";

export const RENDERS_BUCKET = "withub-portfolio-renders";
const IMPORT_TYPES = ["lattes_xml", "github_repo", "certificate"];
const MAX_CERTIFICATES = 20;

const slugify = (name) => (name || "portfolio").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "portfolio";

async function emit(db, type, payload) {
  unwrap(await db.rpc("emit_event", { p_type: type, p_project_id: null, p_payload: payload }));
}

// Portfólio do usuário (lido com o token dele); cria se ainda não existe.
export async function getOrCreatePortfolio({ db, userDb, user }) {
  const mine = unwrap(await userDb.from("portfolios").select("*").eq("owner_id", user.id).maybeSingle());
  if (mine) return mine;
  const profile = unwrap(await userDb.from("profiles").select("full_name,role").eq("id", user.id).maybeSingle());
  if (profile?.role !== "student") throw new HttpError(403, "O portfólio é só para estudantes.");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const row = { id: randomUUID(), owner_id: user.id, slug: `${slugify(profile.full_name)}-${randomUUID().slice(0, 4)}` };
    const { error } = await db.from("portfolios").insert(row);
    if (!error) return { ...row, visibility: "private", theme: "academico", published_version_id: null };
    if (error.code !== "23505") throw new Error(error.message);
    const again = unwrap(await userDb.from("portfolios").select("*").eq("owner_id", user.id).maybeSingle());
    if (again) return again;
  }
  throw new Error("Não foi possível criar o portfólio.");
}

const sourceLabel = (s) => {
  const d = s.snapshot || {};
  switch (s.source_type) {
    case "profile": return `Perfil: ${d.nome || ""}`;
    case "project": return `Projeto: ${d.titulo}`;
    case "contribution": return `Contribuição em ${d.projeto}`;
    case "tag": return `Tags de ${d.projeto}`;
    case "license": return `Licença ${d.codigo}`;
    case "mentorship": return `Mentoria de ${d.mentor} em ${d.projeto}`;
    case "feedback": return `${d.tipo === "decision" ? "Avaliação" : d.tipo === "publish" ? "Publicação" : "Feedback"} em ${d.projeto}`;
    case "lattes_xml": return `Lattes: ${d.tipo}`;
    case "github_repo": return `GitHub: ${d.nome}`;
    case "certificate": return `Certificado: ${d.arquivo}`;
    default: return s.source_type;
  }
};

export async function getOverview({ db, userDb, user }) {
  const portfolio = unwrap(await userDb.from("portfolios").select("*").eq("owner_id", user.id).maybeSingle());
  const [consent, usage] = await Promise.all([
    userDb.rpc("has_ai_consent").then(unwrap),
    db.from("portfolio_ai_usage").select("kind").eq("user_id", user.id).gte("created_at", startOfDay()).limit(200).then(unwrap),
  ]);
  const imports = portfolio
    ? unwrap(await userDb.from("portfolio_sources").select("id,source_type,source_ref,snapshot,collected_at").eq("portfolio_id", portfolio.id).is("version_id", null).limit(500))
    : [];
  const latest = portfolio
    ? unwrap(await userDb.from("portfolio_versions").select("id,status,created_at,published_at,pending_section,error").eq("portfolio_id", portfolio.id).order("created_at", { ascending: false }).limit(1))[0] || null
    : null;
  return {
    portfolio: portfolio && { id: portfolio.id, slug: portfolio.slug, visibility: portfolio.visibility, publishedVersionId: portfolio.published_version_id },
    latestVersion: latest,
    hasConsent: Boolean(consent),
    usageToday: {
      generate: usage.filter((u) => u.kind === "generate").length, generateLimit: config.aiDailyLimit,
      section: usage.filter((u) => u.kind === "section").length, sectionLimit: config.aiSectionDailyLimit,
    },
    imports: imports.map((s) => ({ id: s.id, type: s.source_type, label: sourceLabel(s), collectedAt: s.collected_at })),
    shareUrl: portfolio?.published_version_id ? `${config.publicApiUrl}/share/p/${portfolio.slug}` : null,
  };
}

export async function acceptAiConsent({ userDb }) {
  unwrap(await userDb.rpc("accept_ai_processing"));
}

// POST /portfolio/generate: coleta, calcula o hash e enfileira. Hash igual ao da última versão
// válida → devolve a existente sem chamar o LLM (e sem gastar o limite diário).
export async function requestGeneration({ db, userDb, user, model = config.aiModel }) {
  if (!(await userDb.rpc("has_ai_consent").then(unwrap))) {
    throw new HttpError(403, "Antes de gerar, aceite o tratamento dos seus dados por IA.");
  }
  const portfolio = await getOrCreatePortfolio({ db, userDb, user });
  const collected = await collectSources(userDb, user.id);
  const imported = unwrap(await db.from("portfolio_sources").select("source_type,source_ref,snapshot").eq("portfolio_id", portfolio.id).is("version_id", null).limit(500));
  const sources = [...collected, ...imported.map((s) => ({ source_type: s.source_type, source_ref: s.source_ref, snapshot: s.snapshot }))];
  const hash = inputHash(sources, { model, promptVersion: PROMPT_VERSION });

  const latest = unwrap(await db.from("portfolio_versions").select("id,status,input_hash").eq("portfolio_id", portfolio.id)
    .order("created_at", { ascending: false }).limit(1))[0];
  if (latest && latest.input_hash === hash && latest.status !== "failed") {
    return { versionId: latest.id, status: latest.status, reused: true };
  }

  await assertDailyLimit(db, user.id, "generate");
  const versionId = randomUUID();
  const usageId = randomUUID();
  unwrap(await db.from("portfolio_versions").insert({
    id: versionId, portfolio_id: portfolio.id, status: "generating", model, prompt_version: PROMPT_VERSION, input_hash: hash,
  }));
  unwrap(await db.from("portfolio_sources").insert(sources.map((s) => ({ id: randomUUID(), portfolio_id: portfolio.id, version_id: versionId, ...s }))));
  unwrap(await db.from("portfolio_ai_usage").insert({ id: usageId, user_id: user.id, kind: "generate", version_id: versionId, model }));
  await emit(db, "portfolio.generate.requested", { versionId, usageId, section: null });
  return { versionId, status: "generating" };
}

// Versão do próprio usuário (RLS) com as fontes de cada item.
export async function getVersion({ userDb, id }) {
  const version = unwrap(await userDb.from("portfolio_versions")
    .select("id,portfolio_id,status,content,model,prompt_version,input_tokens,output_tokens,cost_usd,created_at,published_at,pending_section,error").eq("id", id).maybeSingle());
  if (!version) throw new HttpError(404, "Versão não encontrada.");
  const sources = unwrap(await userDb.from("portfolio_sources").select("id,source_type,source_ref,snapshot").eq("version_id", id).limit(2000));
  return {
    ...version,
    sources: sources.map((s) => ({ id: s.id, type: s.source_type, label: sourceLabel(s), snapshot: s.snapshot })),
  };
}

async function ownDraft(userDb, id) {
  const version = unwrap(await userDb.from("portfolio_versions").select("id,portfolio_id,status,pending_section").eq("id", id).maybeSingle());
  if (!version) throw new HttpError(404, "Versão não encontrada.");
  if (version.status !== "draft") throw new HttpError(409, version.status === "published" ? "Versão publicada não pode ser alterada." : "A versão ainda não está pronta para edição.");
  return version;
}

export async function saveEdits({ userDb, id, content }) {
  await ownDraft(userDb, id);
  const sources = unwrap(await userDb.from("portfolio_sources").select("id").eq("version_id", id).limit(2000));
  if (!checkEditedSources(content, sources.map((s) => s.id))) {
    throw new HttpError(400, "Todo item precisa manter ao menos uma fonte da versão.");
  }
  unwrap(await userDb.from("portfolio_versions").update({ content }).eq("id", id));
  return { ok: true };
}

export async function regenerateSection({ db, userDb, user, id, section }) {
  const version = await ownDraft(userDb, id);
  if (version.pending_section) throw new HttpError(409, "Já existe uma seção sendo regenerada.");
  await assertDailyLimit(db, user.id, "section");
  const usageId = randomUUID();
  unwrap(await db.from("portfolio_versions").update({ pending_section: section }).eq("id", id));
  unwrap(await db.from("portfolio_ai_usage").insert({ id: usageId, user_id: user.id, kind: "section", version_id: id, model: config.aiModel }));
  await emit(db, "portfolio.generate.requested", { versionId: id, usageId, section });
  return { versionId: id, status: "draft", pendingSection: section };
}

export async function publishVersion({ db, userDb, user, id, visibility, slug }) {
  const version = await ownDraft(userDb, id);
  if (version.pending_section) throw new HttpError(409, "Espere a regeneração da seção terminar.");
  const portfolio = unwrap(await userDb.from("portfolios").select("id,slug").eq("owner_id", user.id).maybeSingle());
  if (!portfolio || portfolio.id !== version.portfolio_id) throw new HttpError(404, "Portfólio não encontrado.");
  if (slug && slug !== portfolio.slug) {
    const taken = unwrap(await db.from("portfolios").select("id").eq("slug", slug).maybeSingle());
    if (taken) throw new HttpError(409, "Este endereço já está em uso. Escolha outro.");
  }
  const publishedAt = new Date().toISOString();
  unwrap(await db.from("portfolio_versions").update({ status: "published", published_at: publishedAt }).eq("id", id));
  unwrap(await db.from("portfolios").update({ published_version_id: id, visibility, ...(slug ? { slug } : {}) }).eq("id", portfolio.id));
  const finalSlug = slug || portfolio.slug;
  return { versionId: id, slug: finalSlug, visibility, publishedAt, shareUrl: `${config.publicApiUrl}/share/p/${finalSlug}`, pageUrl: `${config.publicAppUrl}/p/${finalSlug}` };
}

async function replaceImports({ db, userDb, user, type, items, append = false }) {
  const portfolio = await getOrCreatePortfolio({ db, userDb, user });
  if (!append) unwrap(await db.from("portfolio_sources").delete().eq("portfolio_id", portfolio.id).eq("source_type", type).is("version_id", null));
  if (items.length) {
    unwrap(await db.from("portfolio_sources").insert(items.map((it) => ({
      id: randomUUID(), portfolio_id: portfolio.id, source_type: type, source_ref: it.ref, snapshot: it.snapshot, version_id: null,
    }))));
  }
  return { imported: items.length };
}

export const importLattes = ({ db, userDb, user, xml }) => {
  let items;
  try { items = parseLattes(xml); } catch (err) { throw new HttpError(400, err.message); }
  return replaceImports({ db, userDb, user, type: "lattes_xml", items });
};

export async function importGithub({ db, userDb, user, username, fetchImpl }) {
  let items;
  try { items = await fetchGithubRepos(username, { fetchImpl }); } catch (err) { throw new HttpError(err.status || 502, err.message); }
  return replaceImports({ db, userDb, user, type: "github_repo", items });
}

export async function importCertificate({ db, userDb, user, buffer, filename }) {
  const portfolio = await getOrCreatePortfolio({ db, userDb, user });
  const count = unwrap(await db.from("portfolio_sources").select("id").eq("portfolio_id", portfolio.id).eq("source_type", "certificate").is("version_id", null).limit(MAX_CERTIFICATES + 1)).length;
  if (count >= MAX_CERTIFICATES) throw new HttpError(409, `Limite de ${MAX_CERTIFICATES} certificados atingido.`);
  let item;
  try { item = await extractCertificate(buffer, filename); } catch (err) { throw new HttpError(400, err.message); }
  return replaceImports({ db, userDb, user, type: "certificate", items: [item], append: true });
}

export async function removeImport({ db, userDb, user, sourceId }) {
  const portfolio = unwrap(await userDb.from("portfolios").select("id").eq("owner_id", user.id).maybeSingle());
  if (!portfolio) throw new HttpError(404, "Portfólio não encontrado.");
  unwrap(await db.from("portfolio_sources").delete().eq("id", sourceId).eq("portfolio_id", portfolio.id).is("version_id", null).in("source_type", IMPORT_TYPES));
}

// DELETE /portfolio (LGPD): apaga o portfólio, versões, fontes, endossos e arquivos gerados.
export async function deletePortfolio({ db, userDb, user }) {
  const portfolio = unwrap(await userDb.from("portfolios").select("id").eq("owner_id", user.id).maybeSingle());
  if (!portfolio) return { deleted: false };
  const { data: files } = await db.storage.from(RENDERS_BUCKET).list(portfolio.id, { limit: 1000 });
  if (files?.length) await db.storage.from(RENDERS_BUCKET).remove(files.map((f) => `${portfolio.id}/${f.name}`));
  unwrap(await userDb.from("portfolios").delete().eq("id", portfolio.id));
  return { deleted: true };
}
