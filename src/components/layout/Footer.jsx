import { Link } from "react-router-dom";
import Logo from "../ui/Logo";
import { CookiePreferencesLink } from "../legal/CookieConsentBanner";

export default function Footer() {
  const cols = [
    ["Portal", [["/entrar", "Criar conta de estudante"], ["/entrar?modo=entrar", "Entrar"], ["/entrar?perfil=mentor", "Portal do mentor"]]],
    ["Plataforma", [["/#como-funciona", "Como funciona"], ["/#projetos", "Projetos"], ["/#arquivos", "Arquivos técnicos"], ["/#mentores", "Para mentores"]]],
  ];
  return (
    <footer className="border-t border-line-soft bg-white">
      <div className="wrap mx-auto max-w-content px-4 py-14 sm:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">Portfólio de projetos STEAM para estudantes, com avaliação de mentores e arquivos técnicos protegidos.</p>
          </div>
          {cols.map(([title, links]) => (
            <div key={title}>
              <p className="eyebrow">{title}</p>
              <ul className="mt-4 space-y-1">
                {links.map(([to, label]) => (
                  <li key={label}>
                    {to.startsWith("/#")
                      ? <a href={to.slice(1)} className="inline-flex min-h-[44px] items-center text-sm text-ink transition hover:text-blue">{label}</a>
                      : <Link to={to} className="inline-flex min-h-[44px] items-center text-sm text-ink transition hover:text-blue">{label}</Link>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-line-soft pt-6 text-xs text-muted sm:flex-row sm:justify-between">
          <span>© 2026 WitHub</span>
          <CookiePreferencesLink className="text-left text-xs text-muted hover:text-blue" />
          <span>Trabalho de Conclusão de Curso</span>
        </div>
      </div>
    </footer>
  );
}
