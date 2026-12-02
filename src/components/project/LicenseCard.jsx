import { Link } from "react-router-dom";
import { BadgeCheck } from "lucide-react";
import QrCode from "../ui/QrCode";

const STATUS = {
  issued: { label: "Credencial emitida", tone: "bg-approved-bg text-approved" },
  provisional: { label: "Provisória", tone: "bg-draft-bg text-draft" },
  revoked: { label: "Revogada", tone: "bg-red-50 text-red-700" },
};

// Licença do projeto com QR code e link para a página pública de verificação.
export default function LicenseCard({ license }) {
  if (!license) return null;
  const status = STATUS[license.status] || STATUS.provisional;
  const verifyPath = `/verificar/${license.code}`;
  const verifyUrl = `${window.location.origin}${verifyPath}`;
  return (
    <div className="card-pad">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><BadgeCheck className="h-4 w-4 text-approved" /> Licença do projeto</h3>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono-num text-base font-bold tracking-wide text-ink">{license.code}</p>
          <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.tone}`}>{status.label}</span>
          <dl className="mt-2 space-y-1 text-xs text-muted">
            <div><dt className="inline font-semibold text-ink">Tipo: </dt><dd className="inline">{license.type}</dd></div>
            <div><dt className="inline font-semibold text-ink">Titular: </dt><dd className="inline">{license.holder}</dd></div>
            <div><dt className="inline font-semibold text-ink">Emitida em: </dt><dd className="inline">{new Date(license.issuedAt).toLocaleDateString("pt-BR")}</dd></div>
          </dl>
        </div>
        <QrCode value={verifyUrl} size={84} label={`QR code para verificar a licença ${license.code}`} />
      </div>
      <Link to={verifyPath} className="link mt-3 inline-block text-xs">Abrir página pública de verificação</Link>
      {license.status !== "issued" && (
        <p className="mt-2 rounded-md bg-cloud px-2.5 py-1.5 text-[11px] text-muted">A credencial assinada é emitida quando um mentor aprova ou publica o projeto.</p>
      )}
    </div>
  );
}
