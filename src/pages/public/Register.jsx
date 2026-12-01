import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, BookOpen, Building2, ClipboardCheck, FolderGit2, GraduationCap, Lock, Mail,
  MessageCircle, MessagesSquare, Presentation, ShieldCheck, User,
} from "lucide-react";
import Logo from "../../components/ui/Logo";
import Notice from "../../components/ui/Notice";
import MentorSignup from "../../components/auth/MentorSignup";
import { Field as Input, fieldClass as field } from "../../components/ui/FormField";
import { INSTITUTIONS, homeFor, registerStudent, signIn } from "../../services/api";

const PANEL = {
  student: {
    photo: "/projects/rover-ita2.jpg",
    title: "Seu espaço para mostrar o que você constrói",
    perks: [
      [FolderGit2, "Publique projetos com fotos, skills e tecnologias"],
      [MessageCircle, "Receba curtidas, comentários e reposts"],
      [Building2, "Arquivos técnicos visíveis só para mentores e sua instituição"],
    ],
  },
  mentor: {
    photo: "/projects/protese-mao2.jpg",
    title: "Acompanhe e valide o que seus estudantes constroem",
    perks: [
      [ClipboardCheck, "Aprove, peça ajustes e publique projetos"],
      [ShieldCheck, "Acesse os materiais técnicos dos projetos que orienta"],
      [MessagesSquare, "Converse com outros mentores no chat"],
    ],
  },
};

export default function Register() {
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const [params, setParams] = useSearchParams();
  const portal = params.get("perfil") === "mentor" ? "mentor" : "student";
  const [mode, setMode] = useState(params.get("modo") === "entrar" ? "signin" : "signup");
  const [f, setF] = useState({ name: "", email: "", institution: "", course: "", password: "", terms: false });
  const [notice, setNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const panel = PANEL[portal];

  useEffect(() => { document.title = portal === "mentor" ? "WitHub · Portal do mentor" : "WitHub · Criar conta ou entrar"; }, [portal]);

  const switchPortal = (p) => {
    const next = new URLSearchParams(params);
    if (p === "mentor") next.set("perfil", "mentor"); else next.delete("perfil");
    setParams(next, { replace: true });
    setNotice(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      let role = "student";
      if (mode === "signup") {
        if (!f.terms) throw new Error("Aceite os termos de uso e a política de privacidade (LGPD).");
        const result = await registerStudent(f);
        if (result.needsEmailConfirmation) {
          setNotice({ type: "ok", text: "Cadastro iniciado. Confirme seu e-mail pelo link enviado para concluir o acesso." });
          return;
        }
      } else {
        role = await signIn(f);
      }
      navigate(from?.startsWith("/publicacao/") ? from : homeFor(role), { replace: true });
    } catch (err) {
      setNotice({ type: "err", text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const tab = (md, label) => (
    <button type="button" role="tab" aria-selected={mode === md} onClick={() => { setMode(md); setNotice(null); }}
      className={`min-h-[40px] w-full rounded-full text-sm font-semibold transition ${mode === md ? "bg-white text-ink shadow-card" : "text-muted hover:text-ink"}`}>{label}</button>
  );

  return (
    <div className="grid min-h-[100svh] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden bg-navy text-white lg:block">
        <img key={panel.photo} src={panel.photo} alt="" className="animate-rise absolute inset-0 h-full w-full object-cover opacity-40" />
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,46,73,0.55)_0%,rgba(0,60,95,0.92)_70%)]" />
        <div className="relative flex h-full flex-col p-10 xl:p-14">
          <Link to="/" aria-label="Voltar para a página inicial"><Logo light size="lg" /></Link>
          <div key={portal} className="mt-auto" data-enter>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em]">
              {portal === "mentor" ? <Presentation className="h-3.5 w-3.5" /> : <GraduationCap className="h-3.5 w-3.5" />}
              {portal === "mentor" ? "Portal do mentor" : "Portal do estudante"}
            </span>
            <p className="mt-5 max-w-[18ch] font-display text-4xl font-medium leading-[1.05] tracking-[-0.03em] xl:text-5xl">{panel.title}</p>
            <ul className="mt-8 space-y-3.5">
              {panel.perks.map(([Icon, text]) => (
                <li key={text} className="flex items-center gap-3 text-[15px] text-white/90">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15"><Icon className="h-[18px] w-[18px]" /></span>{text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>

      <main id="conteudo" className="relative flex flex-col bg-white px-4 py-8 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Página inicial</Link>
          <Link to="/" className="lg:hidden" aria-label="WitHub"><Logo /></Link>
        </div>

        <div className="animate-rise mx-auto my-auto w-full max-w-md py-8">
          <div role="tablist" aria-label="Tipo de conta" className="mb-8 grid grid-cols-2 gap-1 rounded-full border border-line-soft bg-cloud p-1">
            <button type="button" role="tab" aria-selected={portal === "student"} onClick={() => switchPortal("student")}
              className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full text-sm font-semibold transition ${portal === "student" ? "bg-navy text-white" : "text-muted hover:text-ink"}`}>
              <GraduationCap className="h-4 w-4" /> Estudante
            </button>
            <button type="button" role="tab" aria-selected={portal === "mentor"} onClick={() => switchPortal("mentor")}
              className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full text-sm font-semibold transition ${portal === "mentor" ? "bg-navy text-white" : "text-muted hover:text-ink"}`}>
              <Presentation className="h-4 w-4" /> Mentor
            </button>
          </div>

          {portal === "mentor" ? (
            <MentorSignup initialMode={mode} onSwitch={() => switchPortal("student")} />
          ) : (
            <>
              <h1 className="text-[32px] font-medium leading-tight tracking-[-0.03em] text-ink">{mode === "signup" ? "Crie sua conta de estudante" : "Entre no portal"}</h1>
              <p className="mt-1.5 text-sm text-muted">{mode === "signup" ? "Nome, e-mail e instituição. Depois é só publicar." : "Use o e-mail que você cadastrou."}</p>

              <div role="tablist" aria-label="Criar conta ou entrar" className="mt-6 grid grid-cols-2 gap-1 rounded-full bg-cloud p-1">{tab("signup", "Criar conta")}{tab("signin", "Entrar")}</div>
              <div className="mt-6"><Notice notice={notice} /></div>
              <form className="space-y-4" onSubmit={submit} noValidate>
                {mode === "signup" && (
                  <Input id="name" label="Nome completo" icon={User}><input id="name" required autoComplete="name" value={f.name} onChange={set("name")} placeholder="Como você se chama?" className={field} /></Input>
                )}
                <Input id="email" label="E-mail" icon={Mail}><input id="email" type="email" required autoComplete="email" value={f.email} onChange={set("email")} placeholder="voce@email.com" className={field} /></Input>
                {mode === "signup" && (
                  <>
                    <Input id="institution" label="Instituição de ensino" icon={Building2}>
                      <select id="institution" required value={f.institution} onChange={set("institution")} className={field}>
                        <option value="" disabled>Selecione sua instituição</option>
                        {INSTITUTIONS.map((i) => <option key={i} value={i}>{i}</option>)}
                      </select>
                    </Input>
                    <Input id="course" label="Curso (opcional)" icon={BookOpen}><input id="course" value={f.course} onChange={set("course")} placeholder="Ex.: Engenharia de Computação" className={field} /></Input>
                  </>
                )}
                <Input id="password" label="Senha" icon={Lock}><input id="password" type="password" required autoComplete={mode === "signup" ? "new-password" : "current-password"} value={f.password} onChange={set("password")} placeholder={mode === "signup" ? "Mínimo de 8 caracteres" : "Sua senha"} className={field} /></Input>
                {mode === "signup" && (
                  <label className="flex items-start gap-2.5 text-xs leading-relaxed text-muted">
                    <input type="checkbox" checked={f.terms} onChange={(e) => setF((s) => ({ ...s, terms: e.target.checked }))} className="mt-0.5 h-4 w-4 rounded border-line text-blue" />
                    Li e aceito os termos de uso e a política de privacidade (LGPD).
                  </label>
                )}
                <button type="submit" disabled={submitting} className="btn-primary w-full">
                  {submitting ? "Aguarde…" : mode === "signup" ? "Criar conta e entrar no portal" : "Entrar"}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
