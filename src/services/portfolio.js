import { backendEnabled, backendRequest } from "./backend.js";
import { track } from "./analytics.js";

// Portfólio com IA e verificação de credenciais: dependem da API (a geração usa IA no
// servidor e a verificação tem limite de requisições). Sem a API, avisamos com clareza.
export const UNAVAILABLE = "Este recurso precisa do servidor do WitHub, que está indisponível agora. Tente de novo em alguns minutos.";
export const portfolioAvailable = backendEnabled;

async function call(path, options = {}) {
  const res = await backendRequest(path, { allErrors: true, timeoutMs: 30_000, ...options });
  if (!res) throw new Error(UNAVAILABLE);
  if (!res.ok) throw Object.assign(new Error(res.data?.error || "Não foi possível concluir a ação."), { status: res.status });
  return res.data;
}

export const loadPortfolioOverview = () => call("/api/v1/portfolio");
export const acceptAiConsent = () => call("/api/v1/portfolio/consent", { method: "POST" });
export const generatePortfolio = async () => {
  const result = await call("/api/v1/portfolio/generate", { method: "POST", timeoutMs: 60_000 });
  track("portfolio_generated", { reused: Boolean(result?.reused) });
  return result;
};
export const loadVersion = (id) => call(`/api/v1/portfolio/versions/${id}`);
export const saveVersion = (id, content) => call(`/api/v1/portfolio/versions/${id}`, { method: "PATCH", body: { content } });
export const regenerateSection = (id, section) => call(`/api/v1/portfolio/versions/${id}/regenerate-section`, { method: "POST", body: { section } });
export const publishVersion = async (id, { visibility, slug }) => {
  const result = await call(`/api/v1/portfolio/versions/${id}/publish`, { method: "POST", body: { visibility, ...(slug ? { slug } : {}) } });
  if (visibility !== "private") track("portfolio_shared", { visibility });
  return result;
};
export const importLattes = (xmlText) => call("/api/v1/portfolio/import/lattes", { method: "POST", rawBody: xmlText, contentType: "application/xml" });
export const importGithub = (username) => call("/api/v1/portfolio/import/github", { method: "POST", body: { username } });
export const importCertificate = (file) => call("/api/v1/portfolio/import/certificate", {
  method: "POST", rawBody: file, contentType: "application/pdf", headers: { "X-File-Name": encodeURIComponent(file.name).slice(0, 200) },
});
export const removeImportedSource = (id) => call(`/api/v1/portfolio/sources/${id}`, { method: "DELETE" });
export const deletePortfolio = () => call("/api/v1/portfolio", { method: "DELETE" });

// Mentor
export const loadEndorsementRequests = () => call("/api/v1/mentor/endorsement-requests");
export const endorseProject = (portfolioId, projectId, note) => call(`/api/v1/portfolio/${portfolioId}/endorsements`, { method: "POST", body: { projectId, ...(note ? { note } : {}) } });

// Público (sem login)
export const loadPublicPortfolio = (slug) => call(`/api/v1/p/${encodeURIComponent(slug)}`, { auth: false });
export const verifyLicense = (code) => call(`/api/v1/verify/${encodeURIComponent(code)}`, { auth: false });
