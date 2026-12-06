import { unwrap } from "../../core/errors.js";
import { config } from "../../core/config.js";
import { buildCredential, signCredential, verifyUrlFor, LICENSE_CODE } from "./credential.js";
import { signingKey } from "./keys.js";

// Nomes dos mentores que aprovaram o projeto (decisões "approved" do histórico).
export async function approvingMentors(db, projectId) {
  const decisions = unwrap(await db.from("project_history").select("author_id").eq("project_id", projectId)
    .eq("kind", "decision").eq("to_stage", "approved").limit(20));
  const ids = [...new Set(decisions.map((d) => d.author_id).filter(Boolean))];
  if (!ids.length) return [];
  const people = unwrap(await db.from("profiles").select("id,full_name").in("id", ids));
  return people.map((p) => ({ id: p.id, name: p.full_name }));
}

// Dados públicos da licença para a página de verificação.
// Nunca devolve descrição do projeto, arquivos restritos, e-mail ou ids internos.
export async function verifyCode(db, code, appUrl = config.publicAppUrl) {
  if (!LICENSE_CODE.test(code)) return null;
  const license = unwrap(await db.from("project_licenses").select("project_id,code,license_type,holder_name,issued_at,status").eq("code", code).maybeSingle());
  if (!license) return null;
  const [project, credential, mentors] = await Promise.all([
    db.from("projects").select("title,deleted_at").eq("id", license.project_id).maybeSingle().then(unwrap),
    db.from("project_credentials").select("jwt,kid,issued_at").eq("project_id", license.project_id).maybeSingle().then(unwrap),
    approvingMentors(db, license.project_id),
  ]);
  return {
    code: license.code,
    status: license.status,
    licenseType: license.license_type,
    holder: license.holder_name,
    project: { title: project?.title || "Projeto removido" },
    issuedAt: credential?.issued_at || license.issued_at,
    approvedBy: mentors.map((m) => m.name),
    credential: credential ? { format: "vc+jwt", jwt: credential.jwt, kid: credential.kid } : null,
    verifyUrl: verifyUrlFor(appUrl, license.code),
  };
}

// Emite a credencial assinada de um projeto aprovado ou publicado. Idempotente: se já
// existe, não reemite. Licença revogada não é reemitida.
export async function issueCredential(db, projectId, log, { key, issuerUrl = config.publicApiUrl, appUrl = config.publicAppUrl } = {}) {
  const license = unwrap(await db.from("project_licenses").select("project_id,code,holder_name,issued_at,status").eq("project_id", projectId).maybeSingle());
  if (!license) return "no-license";
  if (license.status === "revoked") return "revoked";
  const existing = unwrap(await db.from("project_credentials").select("project_id").eq("project_id", projectId).maybeSingle());
  if (existing) {
    if (license.status !== "issued") unwrap(await db.from("project_licenses").update({ status: "issued" }).eq("project_id", projectId));
    return "already";
  }
  const signer = key || await signingKey();
  if (!signer) { log.warn({ projectId }, "CREDENTIAL_SIGNING_KEY ausente: credencial não emitida"); return "no-key"; }
  const project = unwrap(await db.from("projects").select("title").eq("id", projectId).maybeSingle());
  const mentors = await approvingMentors(db, projectId);
  const issuedAt = new Date().toISOString();
  const credential = buildCredential({
    code: license.code, holderName: license.holder_name, projectTitle: project?.title || "Projeto",
    issuedAt, approvedBy: mentors.map((m) => m.name), issuerUrl, appUrl,
  });
  const jwt = await signCredential(credential, signer);
  const { error } = await db.from("project_credentials").insert({ project_id: projectId, license_code: license.code, credential, jwt, kid: signer.kid, issued_at: issuedAt });
  if (error && error.code !== "23505") throw new Error(error.message);
  unwrap(await db.from("project_licenses").update({ status: "issued" }).eq("project_id", projectId));
  log.info({ projectId, code: license.code }, "credencial emitida");
  return "issued";
}
