import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "../../components/layout/AppShell";
import { mentorNavFor } from "../../components/layout/navs";
import CategoryChip from "../../components/ui/CategoryChip";
import Notice from "../../components/ui/Notice";
import { categories } from "../../data/projects";
import { useApi } from "../../services/useApi";
import { offerMentorship, recommendProjects, searchProjects } from "../../services/api";
import { useDebouncedValue } from "../../hooks/useDebouncedValue.js";

const TABS = [{ key: "recommended", label: "Recomendados" }, { key: "all", label: "Todos os projetos" }];

export default function MentorExplore() {
  const { user } = useApi();
  const [tab, setTab] = useState("recommended");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [notice, setNotice] = useState(null);
  const [recs, setRecs] = useState([]);
  useEffect(() => { let active = true; recommendProjects().then((rows) => { if (active) setRecs(rows); }).catch((error) => setNotice({ type: "err", text: error.message })); return () => { active = false; }; }, [user.id]);
  const reasonsOf = new Map(recs.map((r) => [r.post.id, r.reasons]));
  // Só projetos ainda não publicados: a publicação depende do aval do mentor.
  const posts = recs.map((r) => r.post);
  const base = tab === "recommended" ? recs.map((r) => r.post) : posts;
  const term = useDebouncedValue(q.trim(), 300);
  const [found, setFound] = useState(null); // null = sem busca ativa
  useEffect(() => {
    let active = true;
    if (term.length < 2) { Promise.resolve().then(() => { if (active) setFound(null); }); return () => { active = false; }; }
    searchProjects({ q: term, category: cat === "all" ? null : cat, limit: 60 })
      .then((page) => { if (active) setFound(page.entries.map((e) => e.post)); })
      .catch((error) => { if (active) setNotice({ type: "err", text: error.message }); });
    return () => { active = false; };
  }, [term, cat]);
  const list = found ?? base.filter((p) => cat === "all" || p.category === cat);
  const offer = (id) => offerMentorship(id).then(() => setNotice({ type: "ok", text: "Oferta enviada. O estudante precisa autorizar a mentoria." })).catch((e) => setNotice({ type: "err", text: e.message }));
  return (
    <AppShell nav={mentorNavFor(user.id)} user={user} subtitle="Mentor">
      <div className="mb-6">
        <h1 className="page-title">Explorar projetos</h1>
        <p className="page-sub">Projetos ainda não publicados, visíveis para você. Um projeto só vai ao feed com o aval de um mentor. Oferecer mentoria só vale depois que o estudante autorizar.</p>
      </div>
      <Notice notice={notice} />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Seção">
        {TABS.map((t) => <button key={t.key} onClick={() => setTab(t.key)} aria-pressed={tab === t.key} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${tab === t.key ? "border-transparent bg-ink text-white" : "border-line-soft bg-white text-muted hover:border-line"}`}>{t.label}</button>)}
      </div>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px]">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por título, tecnologia ou autor…" aria-label="Buscar projetos" className="h-11 rounded-full border border-line bg-white px-4 text-sm focus:border-blue focus:outline-none focus:ring-4 focus:ring-blue-50" />
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Área STEAM" className="rounded-lg border border-line bg-white px-3 py-2 text-sm">
          <option value="all">Todas as áreas STEAM</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </div>
      {list.length === 0 ? (
        <p className="card p-8 text-center text-sm text-muted">{found ? `Nenhum projeto encontrado para “${term}”.` : tab === "recommended" ? "Nenhuma recomendação para o seu perfil. Complete suas especialidades e áreas STEAM no perfil." : "Nenhum projeto não publicado encontrado."}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <article key={p.id} className="flex flex-col overflow-hidden card">
              {p.images[0] ? <img src={p.images[0]} alt={`Capa de ${p.title}`} className="h-32 w-full object-cover" /> : <div className={`h-32 bg-navy`} />}
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center gap-2"><CategoryChip id={p.category} />{p.visibility !== "public" && <span className="rounded-full bg-draft-bg px-2 py-0.5 text-[11px] font-medium text-draft">Não publicado</span>}</div>
                <Link to={`/mentor/projetos/${p.id}`} className="text-[15px] font-semibold leading-snug text-ink hover:text-blue">{p.title}</Link>
                <p className="text-xs text-muted">por {p.authorName}</p>
                {(tab === "recommended" || found) && reasonsOf.has(p.id) && <p className="text-xs text-muted">{(reasonsOf.get(p.id) || []).join(" · ")}</p>}
                <div className="mt-auto flex gap-2 pt-3">
                  <Link to={`/mentor/projetos/${p.id}`} className="btn-secondary btn-sm">Ver projeto</Link>
                  <button onClick={() => offer(p.id)} className="btn-primary btn-sm">Oferecer mentoria</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
