import { useEffect, useState } from "react";
import { Award } from "lucide-react";
import Notice from "../ui/Notice";
import { endorseProject, loadEndorsementRequests, portfolioAvailable } from "../../services/portfolio";

// Painel do mentor: projetos que ele aprovou, de estudantes com portfólio, ainda sem endosso.
export default function EndorsementRequests() {
  const [items, setItems] = useState(null);
  const [notes, setNotes] = useState({});
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (!portfolioAvailable) return undefined;
    let active = true;
    loadEndorsementRequests().then((r) => { if (active) setItems(r.items); }).catch(() => { if (active) setItems([]); });
    return () => { active = false; };
  }, []);

  if (!portfolioAvailable || !items) return null;
  const key = (it) => `${it.portfolioId}:${it.projectId}`;
  const endorse = async (it) => {
    setBusy(key(it)); setNotice(null);
    try {
      await endorseProject(it.portfolioId, it.projectId, (notes[key(it)] || "").trim());
      setItems((list) => list.filter((x) => key(x) !== key(it)));
      setNotice({ type: "ok", text: `Projeto "${it.projectTitle}" endossado.` });
    } catch (e) {
      setNotice({ type: "err", text: e.message });
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="card-pad mt-6" aria-labelledby="endorse-title">
      <h2 id="endorse-title" className="flex items-center gap-2 font-display text-lg font-semibold text-ink"><Award className="h-5 w-5 text-blue" aria-hidden="true" /> Pedidos de endosso</h2>
      <p className="mt-1 text-sm text-muted">Projetos que você aprovou e que já estão no portfólio do estudante. O endosso mostra o selo “Validado por você” e, se quiser, uma frase curta.</p>
      <Notice notice={notice} />
      {items.length === 0 ? (
        <p className="mt-3 rounded-lg bg-cloud px-3 py-4 text-sm text-muted">Nenhum pedido no momento.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((it) => (
            <li key={key(it)} className="rounded-xl border border-line-soft p-3">
              <p className="text-sm font-semibold text-ink">{it.projectTitle}</p>
              <p className="text-xs text-muted">{it.studentName}{it.published ? " · portfólio publicado" : " · portfólio em rascunho"}</p>
              <label htmlFor={`note-${key(it)}`} className="mt-2 block text-xs font-medium text-muted">Recomendação (opcional, até 280 caracteres)</label>
              <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                <input id={`note-${key(it)}`} maxLength={280} value={notes[key(it)] || ""} onChange={(e) => setNotes((n) => ({ ...n, [key(it)]: e.target.value }))} className="h-9 min-w-0 flex-1 rounded-lg border border-line px-3 text-sm" />
                <button type="button" onClick={() => endorse(it)} disabled={busy === key(it)} className="btn-primary btn-sm">{busy === key(it) ? "Enviando…" : "Endossar"}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
