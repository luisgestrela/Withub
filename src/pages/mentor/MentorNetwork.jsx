import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MessageSquare, Search } from "lucide-react";
import { AppShell } from "../../components/layout/AppShell";
import { mentorNavFor } from "../../components/layout/navs";
import Avatar from "../../components/ui/Avatar";
import Notice from "../../components/ui/Notice";
import { useApi } from "../../services/useApi";
import { listMentors, startDirectChat } from "../../services/api";
import { useDebouncedValue } from "../../hooks/useDebouncedValue.js";

export default function MentorNetwork() {
  const { user } = useApi();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [notice, setNotice] = useState(null);
  const [mentors, setMentors] = useState([]);
  const term = useDebouncedValue(q.trim(), 300);
  useEffect(() => { let active = true; listMentors(term).then((rows) => { if (active) setMentors(rows.filter((m) => m.id !== user.id)); }).catch((error) => setNotice({ type: "err", text: error.message })); return () => { active = false; }; }, [term, user.id]);
  const chat = (id) => startDirectChat(id).then((conversationId) => navigate(`/mentor/chat/${conversationId}`)).catch((e) => setNotice({ type: "err", text: e.message }));
  return (
    <AppShell nav={mentorNavFor(user.id)} user={user} subtitle="Mentor">
      <div className="mb-6">
        <h1 className="page-title">Conexões</h1>
        <p className="page-sub">Encontre outros mentores por nome, especialidade, instituição ou área de atuação e inicie uma conversa.</p>
      </div>
      <Notice notice={notice} />
      <div className="relative mb-5 max-w-lg">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar mentores…" aria-label="Buscar mentores" className="w-full rounded-lg border border-line bg-white py-2.5 pl-9 pr-3 text-sm focus:border-blue focus:outline-none focus:ring-1 focus:ring-blue" />
      </div>
      {mentors.length === 0 ? (
        <p className="card p-8 text-center text-sm text-muted">{q ? "Nenhum mentor encontrado para essa busca." : "Ainda não há outros mentores cadastrados."}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {mentors.map((m) => (
            <article key={m.id} className="flex flex-col card p-4">
              <div className="flex items-start gap-3">
                <Avatar person={m} size="lg" />
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-bold text-ink">{m.name}</h2>
                  <p className="text-xs text-muted">{m.position}</p>
                  <p className="text-xs text-muted">{m.institution}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {m.specialties.slice(0, 4).map((s) => <span key={s} className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue">{s}</span>)}
              </div>
              <div className="mt-auto flex gap-2 pt-4">
                <Link to={`/mentores/${m.id}`} className="btn-secondary btn-sm">Ver perfil</Link>
                <button onClick={() => chat(m.id)} className="inline-flex items-center gap-1.5 btn-primary btn-sm"><MessageSquare className="h-3.5 w-3.5" /> Conversar</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
