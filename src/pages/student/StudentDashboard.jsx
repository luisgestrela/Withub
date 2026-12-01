import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Bell, CheckCircle2, ChevronRight, FolderGit2, Heart, MessageCircle, Plus, Users2 } from "lucide-react";
import { AppShell } from "../../components/layout/AppShell";
import { studentNav } from "../../components/layout/navs";
import StatCard from "../../components/ui/StatCard";
import StatusBadge from "../../components/ui/StatusBadge";
import CategoryChip from "../../components/ui/CategoryChip";
import { useApi } from "../../services/useApi";
import { projectRows } from "../../services/studentProjects";
import { loadStudentSummary } from "../../services/database.js";

export default function StudentDashboard() {
  const { user } = useApi();
  const [s, setStats] = useState({ projects: 0, published: 0, likes: 0, comments: 0 });
  const [rows, setRows] = useState([]);
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    Promise.all([loadStudentSummary(), projectRows()]).then(([summary, projects]) => {
      setStats(summary.summary); setRecent(summary.recent.slice(0, 4)); setRows(projects.slice(0, 5));
    }).catch(() => {});
  }, [user.id]);
  const shortcuts = studentNav.filter((n) => n.to !== "/aluno" && n.to !== "/aluno/novo-projeto");

  return (
    <AppShell nav={studentNav} user={user}>
      <div className="page-head animate-rise">
        <div>
          <p className="eyebrow mb-2">Meu painel</p>
          <h1 className="page-title">Olá, {user.name.split(" ")[0]}</h1>
          <p className="page-sub">Acompanhe a etapa e o alcance dos seus projetos na comunidade.</p>
        </div>
        <Link to="/aluno/novo-projeto" className="btn-primary"><Plus className="h-4 w-4" /> Novo projeto</Link>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Projetos" value={String(s.projects)} icon={FolderGit2} />
        <StatCard label="Publicados no feed" value={String(s.published)} accent="text-approved" icon={CheckCircle2} />
        <StatCard label="Curtidas recebidas" value={String(s.likes)} accent="text-blue" icon={Heart} />
        <StatCard label="Comentários recebidos" value={String(s.comments)} accent="text-violet" icon={MessageCircle} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
        <section className="card-pad" aria-labelledby="dash-projects">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div>
              <h2 id="dash-projects" className="font-display text-lg font-semibold text-ink">Meus projetos acadêmicos</h2>
              {user.institution && <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted"><Users2 className="h-3.5 w-3.5" /> {user.institution}</p>}
            </div>
            <Link to="/aluno/projetos" className="link inline-flex items-center gap-1 text-xs">Ver todos <ArrowUpRight className="h-3.5 w-3.5" /></Link>
          </div>
          {rows.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-line p-8 text-center">
              <p className="text-sm text-muted">Publique seu primeiro projeto para aparecer no feed da comunidade.</p>
              <Link to="/aluno/novo-projeto" className="btn-secondary btn-sm mt-4"><Plus className="h-4 w-4" /> Publicar projeto</Link>
            </div>
          ) : (
            <div className="divide-y divide-line-soft">
              {rows.map((p) => (
                <Link key={p.id} to={p.to} className="group -mx-2 flex flex-col gap-2 rounded-xl px-2 py-4 transition hover:bg-cloud sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-ink group-hover:text-blue">{p.title}</h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2"><span className="text-xs text-muted">{p.updated}</span><span className="text-line">·</span><CategoryChip id={p.category} /></div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3"><StatusBadge status={p.status} label={p.label} /><ChevronRight className="h-4 w-4 text-muted transition group-hover:translate-x-0.5" /></div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-6">
          <section className="card-pad" aria-labelledby="dash-activity">
            <div className="flex items-center justify-between gap-3">
              <h2 id="dash-activity" className="font-display text-lg font-semibold text-ink">Atividade recente</h2>
              <Link to="/aluno/notificacoes" className="link inline-flex items-center gap-1 text-xs">Notificações <ArrowUpRight className="h-3.5 w-3.5" /></Link>
            </div>
            {recent.length === 0 ? (
              <p className="mt-3 rounded-xl bg-cloud px-3 py-4 text-sm text-muted">Quando alguém comentar ou repostar seus projetos, você verá aqui.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line-soft">
                {recent.map((n) => (
                  <li key={n.id}>
                    <Link to={n.to} className="flex gap-3 py-3 text-sm text-ink hover:text-blue">
                      <Bell className="mt-0.5 h-4 w-4 shrink-0 text-blue" />
                      <span>{n.text}<span className="mt-0.5 block text-xs text-muted">{new Date(n.at).toLocaleString("pt-BR")}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <nav aria-label="Acesso rápido" className="grid grid-cols-2 gap-3">
            {shortcuts.map(({ to, label, icon: Icon }) => (
              <Link key={to} to={to} className="card lift flex min-h-[56px] items-center gap-2.5 p-4 text-sm font-semibold text-ink hover:border-blue hover:text-blue">
                <Icon className="h-4 w-4 shrink-0 text-blue" /> {label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </AppShell>
  );
}
