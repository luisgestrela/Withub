import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bell, ChevronDown, FolderGit2, LogOut, Menu, Search, User } from "lucide-react";
import Logo from "../ui/Logo";
import Avatar from "../ui/Avatar";
import { homeFor, logout, unreadNotificationCount } from "../../services/api";

// Barra superior do portal: busca no feed, notificações e menu da conta.
export default function PortalHeader({ user, onMenu }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const [unread, setUnread] = useState(0);
  useEffect(() => { unreadNotificationCount().then(setUnread).catch(() => setUnread(0)); }, [user.id]);
  const mentor = user.role === "mentor";

  const search = (e) => { e.preventDefault(); navigate(q.trim() ? `/feed?q=${encodeURIComponent(q.trim())}` : "/feed"); };

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onClick); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const exit = () => {
    setOpen(false);
    logout().finally(() => navigate("/", { replace: true }));
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line-soft bg-white/85 backdrop-blur-md">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        {onMenu && (
          <button type="button" onClick={onMenu} aria-label="Abrir menu" className="-ml-1 flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-cloud lg:hidden">
            <Menu className="h-5 w-5" />
          </button>
        )}
        <Link to={homeFor(user.role)} className="lg:hidden"><Logo /></Link>

        <form onSubmit={search} role="search" className="relative hidden w-full max-w-md md:block">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar projetos e tecnologias" aria-label="Buscar no feed"
            className="h-10 w-full rounded-full border border-line-soft bg-cloud pl-10 pr-4 text-sm placeholder:text-muted focus:border-blue focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-50" />
        </form>

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <Link to={mentor ? "/mentor/notificacoes" : "/aluno/notificacoes"} aria-label={unread ? `Notificações (${unread} não lidas)` : "Notificações"}
            className="relative flex h-11 w-11 items-center justify-center rounded-full text-muted transition hover:bg-cloud hover:text-ink">
            <Bell className="h-5 w-5" />
            {unread > 0 && <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-violet px-1 text-[10px] font-bold text-white">{unread}</span>}
          </Link>

          <div className="relative" ref={box}>
            <button onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label="Menu da conta"
              className="flex min-h-[44px] items-center gap-2.5 rounded-full py-1 pl-1 pr-2.5 transition hover:bg-cloud">
              <Avatar person={user} size="sm" />
              <span className="hidden max-w-[11rem] text-left sm:block">
                <span className="block truncate text-sm font-semibold leading-tight text-ink">{user.name}</span>
                <span className="block text-xs leading-tight text-muted">{mentor ? "Mentor" : "Estudante"}</span>
              </span>
              <ChevronDown className={`h-4 w-4 text-muted transition ${open ? "rotate-180" : ""}`} />
            </button>

            {open && (
              <div role="menu" className="animate-rise absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-line-soft bg-white shadow-raised">
                <div className="border-b border-line-soft px-4 py-3">
                  <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
                  {user.email && <p className="truncate text-xs text-muted">{user.email}</p>}
                  {user.institution && <p className="mt-0.5 truncate text-xs text-muted">{user.institution}</p>}
                </div>
                {mentor && (
                  <Link to={`/mentores/${user.id}`} role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-4 py-3 text-sm text-ink hover:bg-cloud">
                    <User className="h-4 w-4 text-muted" /> Meu perfil
                  </Link>
                )}
                <Link to={mentor ? "/mentor/projetos" : "/aluno/projetos"} role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-4 py-3 text-sm text-ink hover:bg-cloud">
                  <FolderGit2 className="h-4 w-4 text-muted" /> Meus projetos
                </Link>
                <button role="menuitem" onClick={exit} className="flex w-full items-center gap-2.5 border-t border-line-soft px-4 py-3 text-left text-sm font-semibold text-red-600 hover:bg-red-50">
                  <LogOut className="h-4 w-4" /> Sair da conta
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
