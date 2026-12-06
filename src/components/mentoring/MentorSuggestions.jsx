import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, RefreshCw, UserPlus, Check } from "lucide-react";
import * as api from "../../services/api";

const MAX_POLLS = 6; // o vetor do projeto é gerado pelo worker logo depois de salvar
const POLL_MS = 4000;

// Sugestões de mentores para um projeto (matching por similaridade).
// canInvite: só o dono convida (RPC invite_mentor); mentores apenas veem.
export default function MentorSuggestions({ projectId, canInvite = false, title = "Mentores sugeridos para este projeto" }) {
  const [state, setState] = useState({ status: "loading", items: [] });
  const [polls, setPolls] = useState(0);
  const [invited, setInvited] = useState({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try { setState(await api.mentorSuggestions(projectId)); setError(""); }
    catch (e) { setState({ status: "error", items: [] }); setError(e.message); }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (state.status !== "processing" || polls >= MAX_POLLS) return undefined;
    const timer = setTimeout(() => { setPolls((n) => n + 1); load(); }, POLL_MS);
    return () => clearTimeout(timer);
  }, [state.status, polls, load]);

  const invite = async (mentor) => {
    try {
      await api.inviteMentor(projectId, mentor.mentorId);
      setInvited((m) => ({ ...m, [mentor.mentorId]: true }));
    } catch (e) { setError(e.message); }
  };

  if (state.status === "unavailable") return null; // sem a API não há matching; a tela segue normal

  return (
    <section className="card-pad" aria-labelledby={`sug-${projectId}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id={`sug-${projectId}`} className="flex items-center gap-2 text-sm font-bold text-ink"><Sparkles className="h-4 w-4 text-violet" aria-hidden="true" /> {title}</h2>
        <button type="button" onClick={() => { setPolls(0); load(); }} aria-label="Atualizar sugestões de mentores" className="rounded p-1 text-muted hover:text-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {error && <p role="alert" className="mb-2 text-xs text-red-700">{error}</p>}
      {state.status === "loading" && <p className="text-sm text-muted">Buscando mentores…</p>}
      {state.status === "processing" && (
        <p className="text-sm text-muted" aria-live="polite">
          {polls < MAX_POLLS ? "Analisando o projeto para encontrar mentores compatíveis…" : "A análise ainda não terminou. Use o botão de atualizar daqui a pouco."}
        </p>
      )}
      {state.status === "ready" && state.items.length === 0 && <p className="text-sm text-muted">Nenhum mentor disponível no momento com perfil próximo a este projeto.</p>}
      <ul className="space-y-3">
        {state.items.map((m) => (
          <li key={m.mentorId} className="rounded-lg border border-line-soft p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link to={`/mentores/${m.mentorId}`} className="text-sm font-semibold text-ink hover:text-blue">{m.name}</Link>
                <p className="text-xs text-muted">{[m.position, m.institution].filter(Boolean).join(" · ")}</p>
              </div>
              {canInvite && (
                invited[m.mentorId]
                  ? <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-approved"><Check className="h-3.5 w-3.5" aria-hidden="true" /> Convite enviado</span>
                  : <button type="button" onClick={() => invite(m)} aria-label={`Convidar ${m.name} para mentorar o projeto`} className="btn-secondary btn-sm inline-flex shrink-0 items-center gap-1"><UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Convidar</button>
              )}
            </div>
            <p className="mt-2 text-xs text-ink"><span className="font-semibold">Por que este mentor: </span>{m.reason.text}</p>
            {m.reason.commonTerms.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Especialidades em comum">
                {m.reason.commonTerms.map((t) => <li key={t.specialty} className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet">{t.specialty}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
