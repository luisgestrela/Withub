import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, Bell, CalendarDays, Check, CircleCheck, Compass, FileArchive, FileBox, FileText,
  FolderGit2, Heart, LayoutDashboard, Lock, Menu, MessageCircle, MessagesSquare, Newspaper,
  PenLine, Repeat2, Search, ShieldCheck, X,
} from "lucide-react";
import Logo from "../../components/ui/Logo";
import Footer from "../../components/layout/Footer";

/*
  Landing pública do WitHub (tasteskill 2.5)
  kind: software · hero: centred · tipo: Familjen Grotesk + IBM Plex Mono
  paleta: a da marca (navy #003C5F, azul #0B5FFF, violeta do logo) — pedido do cliente
  ritmo: dark-band (navy) · botões: pill · close: type · footer: columns
  momento: letters-assemble na seção #frase
*/

const SIGNUP = "/entrar";
const MENTOR = "/entrar?perfil=mentor";

const STAGES = [
  { label: "Rascunho", tone: "bg-draft-bg text-draft" },
  { label: "Aguardando avaliação", tone: "bg-review-bg text-review" },
  { label: "Em mentoria", tone: "bg-blue-50 text-blue" },
  { label: "Aprovado", tone: "bg-approved-bg text-approved" },
  { label: "Publicado", tone: "bg-navy text-white" },
];

const PROJECTS = [
  { src: "/projects/rover-ita2.jpg", title: "Rover explorador com LiDAR", area: "Engineering", color: "#166F45", span: "col-span-2 sm:col-span-1 lg:col-span-7 lg:row-span-2" },
  { src: "/projects/protese-mao2.jpg", title: "Prótese de mão com sensores EMG", area: "Technology", color: "#6425F0", span: "lg:col-span-5" },
  { src: "/projects/previsao-safra2.jpg", title: "Previsão de safra com sensores", area: "Science", color: "#0B5FFF", span: "lg:col-span-5" },
  { src: "/projects/sim-eletromag2.jpg", title: "Simulação eletromagnética", area: "Mathematics", color: "#8A5A0A", span: "lg:col-span-4" },
  { src: "/projects/arq-modular2.jpg", title: "Arquitetura modular", area: "Arts", color: "#B5401F", span: "lg:col-span-4" },
  { src: "/projects/drones-genetico.jpg", title: "Rotas de drones por algoritmo genético", area: "Technology", color: "#6425F0", span: "lg:col-span-4" },
];

function Nav() {
  const [open, setOpen] = useState(false);
  const links = [["#como-funciona", "Como funciona"], ["#projetos", "Projetos"], ["#arquivos", "Arquivos técnicos"], ["#mentores", "Para mentores"]];
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-line-soft/70 bg-white/80 backdrop-blur-md">
      <div className="wrap mx-auto flex h-16 w-full max-w-content items-center gap-6 px-4 sm:px-6">
        <Link to="/" aria-label="WitHub, início"><Logo /></Link>
        <nav aria-label="Seções" className="hidden flex-1 items-center justify-center gap-1 lg:flex">
          {links.map(([href, label]) => (
            <a key={href} href={href} className="rounded-full px-3.5 py-2 text-sm font-medium text-muted transition hover:bg-cloud hover:text-ink">{label}</a>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 lg:flex">
          <Link to="/entrar?modo=entrar" className="rounded-full px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-cloud">Entrar</Link>
          <Link to={SIGNUP} className="btn-primary">Criar conta de estudante</Link>
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="menu-mobile" aria-label={open ? "Fechar menu" : "Abrir menu"}
          className="ml-auto flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-cloud lg:hidden">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div id="menu-mobile" className="fixed inset-x-0 bottom-0 top-16 z-50 flex flex-col gap-1 bg-white px-4 py-6 lg:hidden">
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-[52px] items-center border-b border-line-soft font-display text-2xl text-ink">{label}</a>
          ))}
          <Link to="/entrar?modo=entrar" className="flex min-h-[52px] items-center border-b border-line-soft font-display text-2xl text-ink">Entrar</Link>
          <Link to={SIGNUP} className="btn-primary mt-6 w-full">Criar conta de estudante</Link>
        </div>
      )}
    </header>
  );
}

/* Janela do app em HTML real: o feed do WitHub com um projeto publicado. */
function AppWindow() {
  const side = [[Newspaper, "Feed", true], [LayoutDashboard, "Meu painel"], [FolderGit2, "Meus projetos"], [Compass, "Explorar STEAM"], [Bell, "Notificações"]];
  return (
    <div className="overflow-hidden rounded-2xl border border-line-soft bg-white text-left shadow-window">
      <div className="flex h-10 items-center gap-2 border-b border-line-soft bg-cloud px-4">
        <span className="h-2.5 w-2.5 rounded-full bg-line" /><span className="h-2.5 w-2.5 rounded-full bg-line" /><span className="h-2.5 w-2.5 rounded-full bg-line" />
        <span className="mx-auto rounded-full bg-white px-4 py-0.5 font-mono text-[11px] text-muted">withub · feed</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)_240px]">
        <div className="hidden bg-navy p-3 md:block">
          <Logo light size="sm" className="px-2 py-2" />
          <ul className="mt-3 space-y-0.5">
            {side.map(([Icon, label, on]) => (
              <li key={label} className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] ${on ? "bg-white font-semibold text-navy" : "text-white/70"}`}>
                <Icon className={`h-4 w-4 ${on ? "text-blue" : ""}`} /> {label}
              </li>
            ))}
          </ul>
        </div>
        <div className="border-line-soft p-4 md:border-r">
          <div className="flex items-center gap-2 rounded-full border border-line-soft bg-cloud px-3 py-2 text-xs text-muted"><Search className="h-3.5 w-3.5" /> Buscar projetos e tecnologias</div>
          <article className="mt-3 overflow-hidden rounded-xl border border-line-soft">
            <div className="flex items-center gap-2.5 px-3 pt-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-white">MR</span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-tight text-ink">Marina Rocha</p>
                <p className="text-[11px] text-muted">Engenharia Mecatrônica</p>
              </div>
              <span className="rounded-full bg-approved-bg px-2 py-0.5 text-[11px] font-medium text-approved">Publicado</span>
            </div>
            <img src="/projects/rover-ita.jpg" alt="Rover de esteiras com sensor LiDAR em uma pista de entulho" width="1408" height="768" className="mt-3 aspect-[2.3/1] w-full object-cover" />
            <div className="space-y-2 p-3">
              <p className="font-display text-[15px] font-semibold text-ink">Rover explorador autônomo com LiDAR</p>
              <div className="hidden flex-wrap gap-1.5 sm:flex">
                {["ROS 2", "Python", "LiDAR", "SLAM"].map((t) => <span key={t} className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue">{t}</span>)}
              </div>
              <div className="hidden items-center gap-1 border-t border-line-soft pt-2 text-[11px] font-semibold text-muted sm:flex">
                <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-1 text-violet"><Heart className="h-3.5 w-3.5 fill-current" /> Curtir</span>
                <span className="inline-flex items-center gap-1 px-2 py-1"><MessageCircle className="h-3.5 w-3.5" /> Comentar</span>
                <span className="inline-flex items-center gap-1 px-2 py-1"><Repeat2 className="h-3.5 w-3.5" /> Repostar</span>
              </div>
            </div>
          </article>
        </div>
        <div className="hidden space-y-3 p-4 md:block">
          <p className="eyebrow">Mentoria</p>
          <div className="rounded-xl border border-line-soft p-3">
            <p className="text-[13px] font-semibold text-ink">Parecer do mentor</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">Fusão de sensores bem documentada. Projeto aprovado para o feed.</p>
            <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-approved"><CircleCheck className="h-3.5 w-3.5" /> Aprovado</span>
          </div>
          <div className="rounded-xl border border-line-soft p-3">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink"><Lock className="h-3.5 w-3.5 text-navy" /> Arquivos técnicos</p>
            <ul className="mt-2 space-y-1.5 font-mono text-[11px] text-muted">
              <li className="flex items-center gap-1.5"><FileBox className="h-3.5 w-3.5" /> chassi-v3.step</li>
              <li className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> relatorio-final.pdf</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative flex h-[100svh] min-h-[680px] flex-col overflow-hidden pt-16" aria-labelledby="hero-title">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[70%] bg-[radial-gradient(60%_60%_at_50%_0%,#DCE7FF_0%,rgba(237,243,255,0.6)_45%,rgba(255,255,255,0)_100%)]" />
      <div className="wrap relative mx-auto flex w-full max-w-content flex-1 flex-col items-center px-4 pt-14 text-center sm:px-6 sm:pt-20" data-enter>
        <span className="inline-flex items-center gap-2 rounded-full border border-line-soft bg-white px-3.5 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-logo-gradient" /> <span className="hidden sm:inline">Para estudantes e mentores ·</span> 5 áreas STEAM
        </span>
        <h1 id="hero-title" className="mt-5 max-w-[22ch] text-[40px] font-medium leading-[1.02] tracking-[-0.04em] text-ink sm:text-[56px] lg:text-[72px]">
          Portfólio de projetos STEAM para estudantes
        </h1>
        <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-muted sm:text-xl">
          Publique seus projetos com fotos e tecnologias, receba o parecer de um mentor e guarde os arquivos técnicos só para quem acompanha o trabalho.
        </p>
        <div className="mt-7 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
          <Link to={SIGNUP} className="btn-primary w-full sm:w-auto">Criar conta de estudante <ArrowRight className="h-4 w-4" /></Link>
          <Link to={MENTOR} className="btn-secondary w-full sm:w-auto">Ver o portal do mentor</Link>
        </div>
        <div className="relative mt-10 min-h-0 w-full flex-1 overflow-hidden [mask-image:linear-gradient(to_bottom,#000_78%,transparent)]">
          <AppWindow />
        </div>
      </div>
    </section>
  );
}

function Flow() {
  const steps = [
    { icon: PenLine, title: "Publica com fotos e tecnologias", text: "Título, descrição, imagens de até 2 MB, skills e a área STEAM do projeto." },
    { icon: ShieldCheck, title: "Recebe o parecer do mentor", text: "O mentor aprova ou pede ajustes, com justificativa e reuniões agendadas." },
    { icon: Newspaper, title: "Aparece no feed da comunidade", text: "Projeto publicado recebe curtidas, comentários e reposts de outros estudantes." },
  ];
  return (
    <section id="como-funciona" className="flex min-h-[100svh] scroll-mt-16 items-center bg-white py-24" aria-labelledby="flow-title">
      <div className="wrap mx-auto w-full max-w-content px-4 sm:px-6">
        <p className="eyebrow">Como funciona</p>
        <h2 id="flow-title" className="mt-3 max-w-[20ch] text-[32px] font-medium leading-[1.05] tracking-[-0.03em] text-ink sm:text-5xl">
          Do rascunho ao feed em cinco etapas
        </h2>
        <p className="mt-4 max-w-[54ch] text-lg text-muted">Todo projeto passa por um mentor antes de ficar público. Você vê a etapa atual no seu painel.</p>

        <ol className="mt-12 grid grid-cols-1 gap-3 sm:grid-cols-5 sm:gap-0" aria-label="Etapas de um projeto">
          {STAGES.map((s, i) => (
            <li key={s.label} className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-4">
              <div className="flex w-full items-center">
                <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${s.tone}`}>
                  <span className="font-mono">{String(i + 1).padStart(2, "0")}</span> {s.label}
                </span>
                {i < STAGES.length - 1 && (
                  <span aria-hidden="true" className="pulse-track mx-2 hidden h-px flex-1 bg-line sm:block">
                    <span className={`pulse-dot ${i % 2 ? "is-late" : ""}`} />
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }) => (
            <div key={title} className="card-pad">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue"><Icon className="h-5 w-5" /></span>
              <h3 className="mt-5 text-xl font-medium tracking-tight text-ink">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Projects() {
  return (
    <section id="projetos" className="flex min-h-[100svh] scroll-mt-16 items-center bg-cloud py-20" aria-labelledby="projects-title">
      <div className="wrap mx-auto w-full max-w-content px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow">Projetos</p>
            <h2 id="projects-title" className="mt-3 max-w-[22ch] text-[32px] font-medium leading-[1.05] tracking-[-0.03em] text-ink sm:text-5xl">Robôs, próteses e sensores no mesmo feed</h2>
          </div>
          <Link to={SIGNUP} className="link inline-flex items-center gap-1.5 text-sm">Publicar meu projeto <ArrowRight className="h-4 w-4" /></Link>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:auto-rows-[180px] lg:grid-cols-12">
          {PROJECTS.map((p) => (
            <article key={p.src} className={`lift group relative overflow-hidden rounded-2xl bg-white ${p.span}`}>
              <div className="zoom h-28 sm:h-64 lg:absolute lg:inset-0 lg:h-full">
                <img src={p.src} alt={p.title} loading="lazy" className="h-full w-full object-cover" />
              </div>
              <div className="flex flex-col items-start gap-2 bg-white p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-4 lg:absolute lg:inset-x-3 lg:bottom-3 lg:rounded-xl lg:bg-white/92 lg:px-4 lg:py-3 lg:backdrop-blur">
                <p className="text-[13px] font-semibold leading-snug text-ink sm:text-[15px]">{p.title}</p>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium" style={{ color: p.color, borderColor: `${p.color}33`, backgroundColor: `${p.color}0D` }}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: p.color }} /> {p.area}
                </span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Files() {
  const files = [
    [FileBox, "chassi-rover-v3.step", "4,2 MB"],
    [FileBox, "suporte-lidar.stl", "1,8 MB"],
    [FileText, "relatorio-tecnico.pdf", "2,6 MB"],
    [FileArchive, "firmware-ros2.zip", "7,9 MB"],
  ];
  return (
    <section id="arquivos" className="flex min-h-[100svh] scroll-mt-16 items-center bg-navy py-24 text-white" aria-labelledby="files-title">
      <div className="wrap mx-auto grid w-full max-w-content grid-cols-1 items-start gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:gap-16">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-white/60">Arquivos técnicos</p>
          <h2 id="files-title" className="mt-3 max-w-[16ch] text-[32px] font-medium leading-[1.05] tracking-[-0.03em] sm:text-5xl">Arquivos técnicos fora do feed público</h2>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-white/75">
            Anexe modelos STEP e STL, desenhos DWG, PDF ou ZIP de até 10 MB. O feed mostra o projeto; os arquivos abrem só para os mentores do projeto e a sua instituição.
          </p>

        </div>
        <div className="min-w-0 rounded-2xl bg-white p-5 text-ink shadow-window sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-line-soft pb-4">
            <p className="flex items-center gap-2 font-display text-lg font-medium"><Lock className="h-4 w-4 text-navy" /> Materiais restritos</p>
            <span className="rounded-full bg-draft-bg px-2.5 py-1 text-[11px] font-medium text-draft">4 arquivos</span>
          </div>
          <ul className="divide-y divide-line-soft">
            {files.map(([Icon, name, size]) => (
              <li key={name} className="flex items-center gap-3 py-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cloud text-navy"><Icon className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1 truncate font-mono text-[13px] sm:text-sm">{name}</span>
                <span className="shrink-0 font-mono text-xs text-muted">{size}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 grid grid-cols-1 gap-2 rounded-xl bg-cloud p-3 text-xs sm:grid-cols-2">
            <p className="flex items-center gap-2 text-approved"><Check className="h-4 w-4" /> Mentores do projeto</p>
            <p className="flex items-center gap-2 text-approved"><Check className="h-4 w-4" /> Sua instituição</p>
            <p className="flex items-center gap-2 text-muted"><X className="h-4 w-4" /> Visitantes do feed</p>
            <p className="flex items-center gap-2 text-muted"><X className="h-4 w-4" /> Outros estudantes</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Mentors() {
  const items = [
    [ShieldCheck, "Aprova ou pede ajustes com justificativa"],
    [CalendarDays, "Agenda reuniões com a equipe do projeto"],
    [MessagesSquare, "Conversa com outros mentores no chat"],
    [LayoutDashboard, "Acompanha indicadores dos projetos"],
  ];
  return (
    <section id="mentores" className="flex min-h-[100svh] scroll-mt-16 items-center bg-white py-24" aria-labelledby="mentors-title">
      <div className="wrap mx-auto grid w-full max-w-content grid-cols-1 items-start gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:gap-16">
        <div className="lg:order-2">
          <p className="eyebrow">Para mentores</p>
          <h2 id="mentors-title" className="mt-3 max-w-[16ch] text-[32px] font-medium leading-[1.05] tracking-[-0.03em] text-ink sm:text-5xl">Painel do mentor para avaliar projetos</h2>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-muted">Professores e profissionais acompanham os projetos que orientam e decidem quando cada um vai para o feed.</p>
          <ul className="mt-7 space-y-3">
            {items.map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3 text-[15px] text-ink"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet"><Icon className="h-[18px] w-[18px]" /></span>{text}</li>
            ))}
          </ul>
          <Link to={MENTOR} className="btn-navy mt-8">Criar conta de mentor</Link>
        </div>
        <div className="lg:order-1">
          <div className="overflow-hidden rounded-2xl border border-line-soft bg-white shadow-window">
            <div className="zoom h-44 sm:h-52"><img src="/projects/protese-mao.jpg" alt="Estudante testando prótese de mão impressa em 3D com sensores EMG" loading="lazy" className="h-full w-full object-cover" /></div>
            <div className="space-y-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-lg font-medium text-ink">Prótese de mão com sensores EMG</p>
                  <p className="text-xs text-muted">Enviado para avaliação</p>
                </div>
                <span className="shrink-0 rounded-full bg-review-bg px-2.5 py-1 text-[11px] font-medium text-review">Aguardando avaliação</span>
              </div>
              <div className="rounded-xl border border-line-soft bg-cloud p-3 text-sm text-muted">Justificativa: calibração dos canais documentada. Falta o teste de carga da garra.</div>
              <div className="flex flex-wrap gap-2">
                <span className="btn-primary btn-sm pointer-events-none"><Check className="h-4 w-4" /> Aprovar</span>
                <span className="btn-secondary btn-sm pointer-events-none">Pedir ajustes</span>
                <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted"><CalendarDays className="h-4 w-4" /> Reunião quinta, 14h</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* Momento: as letras da frase se montam uma vez quando a seção entra na tela. */
function Statement() {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) { setInView(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setInView(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const text = "Do protótipo ao portfólio.";
  let n = 0;
  const words = text.split(" ").map((word, wi) => (
    <span key={wi}>
      <span className="inline-block whitespace-nowrap">
        {[...word].map((ch, ci) => {
          const k = n++;
          const r = Math.sin(k * 12.9898) * 43758.5453; const f = r - Math.floor(r);
          return <span key={ci} className="ch" style={{ "--dx": `${Math.round((f - 0.5) * 120)}px`, "--dy": `${Math.round((0.5 - f) * 80 + 30)}px`, "--rot": `${Math.round((f - 0.5) * 50)}deg`, "--d": `${k * 28}ms` }}>{ch}</span>;
        })}
      </span>
      {wi < text.split(" ").length - 1 && " "}
    </span>
  ));
  return (
    <section id="frase" className="flex min-h-[100svh] items-center overflow-hidden bg-white py-24" aria-labelledby="statement-title">
      <div className="wrap mx-auto w-full max-w-content px-4 text-center sm:px-6">
        <h2 id="statement-title" ref={ref} aria-label={text} className={`assemble ${inView ? "is-in" : ""} mx-auto max-w-[14ch] text-[48px] font-medium leading-[0.98] tracking-[-0.045em] text-ink sm:text-[88px] lg:text-[120px]`}>
          <span aria-hidden="true">{words}</span>
        </h2>
        <p className="mx-auto mt-8 max-w-[50ch] text-lg text-muted">Cada projeto entra em uma das cinco áreas STEAM e fica no seu perfil.</p>
        <ul className="mx-auto mt-10 grid max-w-4xl grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Áreas STEAM">
          {[["Science", "#0B5FFF"], ["Technology", "#6425F0"], ["Engineering", "#166F45"], ["Arts", "#B5401F"], ["Mathematics", "#8A5A0A"]].map(([label, color]) => (
            <li key={label} className="flex items-center justify-center gap-2 rounded-2xl border px-4 py-4 font-mono text-sm font-medium last:col-span-2 sm:last:col-span-1" style={{ color, borderColor: `${color}33`, backgroundColor: `${color}0D` }}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} /> {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Close() {
  return (
    <section className="flex min-h-[100svh] items-center bg-cloud py-24" aria-labelledby="close-title">
      <div className="wrap mx-auto grid w-full max-w-content grid-cols-1 items-start gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div>
          <img src="/favicon.png" alt="" className="h-14 w-14" />
          <h2 id="close-title" className="mt-8 max-w-[14ch] text-[44px] font-medium leading-[1] tracking-[-0.04em] text-ink sm:text-7xl lg:text-[84px]">
            Sua conta no <span className="bg-logo-gradient bg-clip-text text-transparent">WitHub</span>
          </h2>
          <p className="mt-6 max-w-[44ch] text-lg text-muted">Cadastro com nome, e-mail e instituição de ensino. Depois é só publicar o primeiro projeto.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to={SIGNUP} className="btn-primary">Criar conta de estudante <ArrowRight className="h-4 w-4" /></Link>
            <Link to="/entrar?modo=entrar" className="btn-secondary">Entrar no portal</Link>
          </div>
        </div>
        <div className="zoom overflow-hidden rounded-2xl">
          <img src="/projects/previsao-safra.jpg" alt="Estudante consultando previsão de safra em um tablet no campo, com drone e estação de sensores" loading="lazy" className="aspect-[4/3] w-full object-cover lg:aspect-[4/5]" />
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  useEffect(() => { document.title = "WitHub · Portfólio de projetos STEAM para estudantes"; }, []);
  return (
    <div className="bg-white">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white">Pular para o conteúdo</a>
      <Nav />
      <main id="conteudo">
        <Hero />
        <Flow />
        <Projects />
        <Files />
        <Mentors />
        <Statement />
        <Close />
      </main>
      <Footer />
    </div>
  );
}
