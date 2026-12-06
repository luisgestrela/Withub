import { Link, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { GraduationCap, Presentation, ShieldCheck, X } from "lucide-react";
import Logo from "../ui/Logo";
import Avatar from "../ui/Avatar";
import PortalHeader from "./PortalHeader";
import { homeFor, unreadNotificationCount, unreadTotal } from "../../services/api";
import { useIsAdmin } from "../../hooks/useIsAdmin";
import { CookiePreferencesLink } from "../legal/CookieConsentBanner";

// Layout do portal: barra lateral navy (cor da marca) + barra superior branca + conteúdo.
export function AppShell({ nav: baseNav, user, children }) {
  const location = useLocation();
  const isAdmin = useIsAdmin(user.id);
  const nav = isAdmin ? [...baseNav, { to: "/admin/moderacao", label: "Moderação", icon: ShieldCheck }] : baseNav;
  const [badges, setBadges] = useState({ messages: 0, notifications: 0 });
  const [drawer, setDrawer] = useState(false);
  const mentor = user.role === "mentor";

  useEffect(() => {
    Promise.all([unreadNotificationCount(), mentor ? unreadTotal() : Promise.resolve(0)])
      .then(([notifications, messages]) => setBadges({ notifications, messages }))
      .catch(() => setBadges({ messages: 0, notifications: 0 }));
  }, [mentor, user.id]);

  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setDrawer(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawer]);

  const isActive = (to) => location.pathname === to
    || (to !== "/mentor" && to !== "/aluno" && to !== "/feed" && location.pathname.startsWith(`${to}/`));

  const sidebar = (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="flex h-16 items-center justify-between px-5">
        <Link to={homeFor(user.role)} aria-label="Início do portal"><Logo light /></Link>
        <button type="button" onClick={() => setDrawer(false)} aria-label="Fechar menu" className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10 lg:hidden">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-5 pb-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-white/85">
          {mentor ? <Presentation className="h-3.5 w-3.5" /> : <GraduationCap className="h-3.5 w-3.5" />}
          {mentor ? "Portal do mentor" : "Portal do estudante"}
        </span>
      </div>

      <nav aria-label="Menu do portal" className="mt-3 flex-1 space-y-0.5 overflow-y-auto px-3">
        {nav.map((item) => {
          const active = isActive(item.to);
          const Icon = item.icon;
          const count = item.badge ? badges[item.badge] : 0;
          return (
            <Link key={item.to} to={item.to} onClick={() => setDrawer(false)} aria-current={active ? "page" : undefined}
              className={`group relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition ${active ? "bg-white text-navy" : "text-white/75 hover:bg-white/10 hover:text-white"}`}>
              <Icon className={`h-[18px] w-[18px] ${active ? "text-blue" : ""}`} />
              {item.label}
              {count > 0 && <span className="ml-auto rounded-full bg-violet px-1.5 py-0.5 text-[10px] font-bold text-white" aria-label={`${count} não lidas`}>{count}</span>}
            </Link>
          );
        })}
      </nav>
      <CookiePreferencesLink className="mx-6 mb-1 text-left text-xs text-white/65 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" />

      <div className="shell-profile m-3 flex items-center gap-3 rounded-2xl bg-white/[0.07] p-3">
        <Avatar person={user} size="md" className="ring-2 ring-white/25" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">{user.name}</p>
          <p className="truncate text-xs text-white/65">{user.institution || (mentor ? "Mentor" : "Estudante")}{!mentor && user.course ? ` · ${user.course}` : ""}</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cloud">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">{sidebar}</aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu do portal">
          <button type="button" aria-label="Fechar menu" onClick={() => setDrawer(false)} className="absolute inset-0 bg-ink/40" />
          <div className="animate-rise absolute inset-y-0 left-0 w-[min(86vw,300px)] shadow-window">{sidebar}</div>
        </div>
      )}

      <div className="lg:pl-64">
        <PortalHeader user={user} onMenu={() => setDrawer(true)} />
        <main id="conteudo" className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
