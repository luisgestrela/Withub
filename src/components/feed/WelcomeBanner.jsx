import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useApi } from "../../services/useApi";
import { loadStudentSummary } from "../../services/database.js";

export default function WelcomeBanner() {
  const { user } = useApi();
  const [s, setStats] = useState({ projects: 0, likes: 0, comments: 0 });
  useEffect(() => { if (user.role === "student") loadStudentSummary().then((data) => setStats(data.summary)).catch(() => {}); }, [user.id, user.role]);
  if (user.role !== "student") return null;
  const stats = [[s.projects, "projetos"], [s.likes, "curtidas"], [s.comments, "comentários"]];
  return (
    <section className="animate-rise relative mb-8 overflow-hidden rounded-3xl bg-navy p-6 text-white sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue/40 blur-3xl" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-logo-gradient" />
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-white/60">Portal do estudante</p>
          <h1 className="mt-2 max-w-[22ch] text-3xl font-medium leading-tight tracking-[-0.03em] sm:text-4xl">Olá, {user.name.split(" ")[0]}. O que você construiu hoje?</h1>
          <Link to="/aluno/novo-projeto" className="btn-light mt-6"><Plus className="h-4 w-4" /> Publicar projeto</Link>
        </div>
        <dl className="grid grid-cols-3 gap-3 sm:gap-4">
          {stats.map(([value, label]) => (
            <div key={label} className="rounded-2xl bg-white/[0.08] px-4 py-3 sm:min-w-[110px]">
              <dt className="text-xs text-white/65">{label}</dt>
              <dd className="font-mono-num text-2xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
