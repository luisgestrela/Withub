import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, CircleAlert, Clock3, ShieldX } from "lucide-react";
import Logo from "../../components/ui/Logo";
import QrCode from "../../components/ui/QrCode";
import { verifyLicense } from "../../services/portfolio";

const STATUS = {
  issued: { label: "Credencial válida", icon: BadgeCheck, tone: "bg-approved-bg text-approved", text: "Licença emitida e assinada digitalmente pelo WitHub." },
  provisional: { label: "Licença provisória", icon: Clock3, tone: "bg-draft-bg text-draft", text: "O projeto ainda não foi aprovado por um mentor. A credencial é emitida na aprovação." },
  revoked: { label: "Licença revogada", icon: ShieldX, tone: "bg-red-50 text-red-700", text: "Esta licença foi revogada e não vale mais como credencial." },
};

// Página pública de verificação de licença (sem login).
export default function Verify() {
  const { code = "" } = useParams();
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  useEffect(() => {
    let active = true;
    verifyLicense(code.toUpperCase())
      .then((data) => { if (active) setState({ loading: false, data, error: "" }); })
      .catch((err) => { if (active) setState({ loading: false, data: null, error: err.status === 404 || err.status === 400 ? "Não encontramos uma licença com este código." : err.message }); });
    return () => { active = false; };
  }, [code]);
  const { data } = state;
  const status = data ? STATUS[data.status] || STATUS.provisional : null;

  return (
    <div className="min-h-screen bg-cloud">
      <header className="border-b border-line-soft bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center px-4"><Link to="/" aria-label="WitHub, página inicial"><Logo /></Link></div>
      </header>
      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-10">
        <p className="eyebrow">Verificação de credencial</p>
        <h1 className="page-title mt-2 font-mono-num">{code.toUpperCase()}</h1>
        {state.loading && <p className="card mt-6 p-8 text-center text-sm text-muted" role="status">Verificando…</p>}
        {state.error && (
          <div className="card mt-6 flex items-start gap-3 p-6" role="alert">
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            <p className="text-sm text-ink">{state.error}</p>
          </div>
        )}
        {data && (
          <section className="card mt-6 overflow-hidden" aria-labelledby="verify-status">
            <div className={`flex items-center gap-3 px-6 py-4 ${status.tone}`}>
              <status.icon className="h-6 w-6 shrink-0" aria-hidden="true" />
              <div>
                <h2 id="verify-status" className="text-base font-bold">{status.label}</h2>
                <p className="text-sm">{status.text}</p>
              </div>
            </div>
            <div className="grid gap-6 p-6 sm:grid-cols-[minmax(0,1fr)_auto]">
              <dl className="space-y-3 text-sm">
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Titular</dt><dd className="mt-0.5 text-base font-semibold text-ink">{data.holder}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Projeto</dt><dd className="mt-0.5 text-ink">{data.project.title}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Data de emissão</dt><dd className="mt-0.5 text-ink">{new Date(data.issuedAt).toLocaleDateString("pt-BR", { dateStyle: "long" })}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Aprovado por</dt><dd className="mt-0.5 text-ink">{data.approvedBy.length ? data.approvedBy.join(", ") : "Ainda sem aprovação de mentor"}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Tipo</dt><dd className="mt-0.5 text-ink">{data.licenseType}</dd></div>
              </dl>
              <div className="flex flex-col items-center gap-2">
                <QrCode value={data.verifyUrl} size={136} label="QR code desta página de verificação" />
                <span className="text-xs text-muted">Aponte a câmera para abrir esta página</span>
              </div>
            </div>
            {data.credential && (
              <details className="border-t border-line-soft px-6 py-4 text-sm">
                <summary className="cursor-pointer font-semibold text-ink">Credencial assinada (Open Badges 3.0)</summary>
                <p className="mt-2 text-muted">Formato W3C Verifiable Credential, assinado com Ed25519. Para conferir a assinatura, use a chave pública publicada pelo WitHub em <code className="font-mono-num">/.well-known/jwks.json</code> (chave <code className="font-mono-num">{data.credential.kid.slice(0, 12)}…</code>).</p>
                <textarea readOnly value={data.credential.jwt} rows={4} aria-label="Credencial assinada (JWT)" className="mt-3 w-full rounded-xl border border-line bg-cloud p-3 font-mono-num text-xs text-ink" />
              </details>
            )}
          </section>
        )}
        <p className="mt-6 text-xs text-muted">Esta página mostra apenas dados públicos da licença. Arquivos e informações restritas do projeto nunca aparecem aqui.</p>
      </main>
    </div>
  );
}
