import { useEffect, useId, useRef, useState } from "react";
import { Flag } from "lucide-react";
import * as api from "../../services/api";

// Botão "denunciar" para comentários e projetos. A denúncia vai para a fila de
// moderação; o conteúdo continua visível até um administrador decidir.
export default function ReportButton({ entityType, entityId, label = entityType === "comment" ? "Denunciar comentário" : "Denunciar projeto", compact = true }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("ofensivo");
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState(null); // null | "sending" | "sent" | { error }
  const selectRef = useRef(null);
  const formId = useId();

  useEffect(() => { if (open) selectRef.current?.focus(); }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    setStatus("sending");
    try { await api.reportContent({ entityType, entityId, category, reason: reason.trim() }); setStatus("sent"); setOpen(false); }
    catch (err) { setStatus({ error: err.message }); }
  };

  if (status === "sent") return <span className="text-xs text-muted" role="status">Denúncia enviada. Obrigado!</span>;

  return (
    <div className="inline-block">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={formId} aria-label={label}
        className={`inline-flex items-center gap-1 rounded text-xs text-muted hover:text-red-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue ${compact ? "p-1" : "px-2 py-1"}`}>
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />{!compact && <span>Denunciar</span>}
      </button>
      {open && (
        <form id={formId} onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && setOpen(false)} className="mt-2 w-64 space-y-2 rounded-lg border border-line bg-white p-3 shadow-card">
          <label className="block text-xs font-medium text-ink" htmlFor={`${formId}-cat`}>Motivo</label>
          <select ref={selectRef} id={`${formId}-cat`} value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-md border border-line px-2 py-1.5 text-sm">
            {api.REPORT_CATEGORIES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          <label className="block text-xs font-medium text-ink" htmlFor={`${formId}-txt`}>Detalhes (opcional)</label>
          <textarea id={`${formId}-txt`} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-md border border-line px-2 py-1.5 text-sm" />
          {status?.error && <p role="alert" className="text-xs text-red-700">{status.error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={status === "sending"} className="btn-primary btn-sm">{status === "sending" ? "Enviando…" : "Enviar denúncia"}</button>
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary btn-sm">Cancelar</button>
          </div>
        </form>
      )}
    </div>
  );
}
