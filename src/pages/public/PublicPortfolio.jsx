import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, Check, Copy, Download } from "lucide-react";
import Logo from "../../components/ui/Logo";
import QrCode from "../../components/ui/QrCode";
import { loadPublicPortfolio } from "../../services/portfolio";

const GROUPS = { tecnicas: "Técnicas", conhecimentos: "Conhecimentos", tecnologias: "Tecnologias" };

function Section({ title, children }) {
  return (
    <section className="border-t border-line-soft pt-6">
      <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-navy">{title}</h2>
      <div className="mt-3 space-y-2 text-[15px] leading-relaxed text-ink">{children}</div>
    </section>
  );
}
const Bullets = ({ items }) => <ul className="list-disc space-y-1 pl-5">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>;

// Página pública do portfólio publicado (sem login), legível no celular.
export default function PublicPortfolio() {
  const { slug = "" } = useParams();
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    loadPublicPortfolio(slug)
      .then((data) => { if (active) setState({ loading: false, data, error: "" }); })
      .catch((err) => { if (active) setState({ loading: false, data: null, error: err.status === 404 || err.status === 400 ? "Portfólio não encontrado ou ainda não publicado." : err.message }); });
    return () => { active = false; };
  }, [slug]);

  // Título, JSON-LD e indexação desta página.
  useEffect(() => {
    const data = state.data;
    if (!data) return undefined;
    const previous = document.title;
    document.title = `${data.owner.name} · Portfólio acadêmico · WitHub`;
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.text = JSON.stringify(data.jsonLd);
    document.head.appendChild(script);
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = data.visibility === "link" ? "noindex" : "index";
    document.head.appendChild(robots);
    return () => { document.title = previous; script.remove(); robots.remove(); };
  }, [state.data]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(state.data.shareUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  };

  const d = state.data;
  const c = d?.content;
  const endorsementsOf = (projectId) => (d?.endorsements || []).filter((e) => e.projectId === projectId);

  return (
    <div className="min-h-screen bg-cloud">
      <header className="border-b border-line-soft bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4">
          <Link to="/" aria-label="WitHub, página inicial"><Logo /></Link>
          <span className="text-xs text-muted">Portfólio acadêmico</span>
        </div>
      </header>
      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        {state.loading && <p className="card p-8 text-center text-sm text-muted" role="status">Carregando portfólio…</p>}
        {state.error && <p className="card p-8 text-center text-sm text-ink" role="alert">{state.error}</p>}
        {d && (
          <article className="card space-y-6 p-6 sm:p-10">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h1 className="font-display text-3xl font-semibold tracking-tight text-navy sm:text-4xl">{d.owner.name}</h1>
                {(d.owner.course || d.owner.institution) && <p className="mt-1 text-muted">{[d.owner.course, d.owner.institution].filter(Boolean).join(" · ")}</p>}
                <div className="mt-5 flex flex-wrap gap-2">
                  <a href={d.pdfUrl} className="btn-primary btn-sm" download><Download className="h-4 w-4" aria-hidden="true" /> Baixar PDF</a>
                  <button type="button" onClick={copy} className="btn-secondary btn-sm" aria-live="polite">
                    {copied ? <><Check className="h-4 w-4" aria-hidden="true" /> Link copiado</> : <><Copy className="h-4 w-4" aria-hidden="true" /> Copiar link</>}
                  </button>
                </div>
              </div>
              <div className="flex flex-col items-center gap-1 self-center sm:self-start">
                <QrCode value={d.pageUrl} size={112} label="QR code deste portfólio" />
                <span className="text-[11px] text-muted">Abrir no celular</span>
              </div>
            </div>

            {c.resumo?.text && <Section title="Resumo"><p>{c.resumo.text}</p></Section>}
            {c.formacao.length > 0 && <Section title="Formação"><Bullets items={c.formacao.map((i) => i.text)} /></Section>}
            {c.projetos.length > 0 && (
              <Section title="Projetos">
                <div className="space-y-4">
                  {c.projetos.map((p, i) => (
                    <div key={i} className="rounded-2xl border border-line-soft p-4">
                      <h3 className="font-display text-lg font-semibold text-ink">{p.titulo}</h3>
                      {p.papel && <p className="mt-1 text-sm"><span className="font-semibold">Papel:</span> {p.papel}</p>}
                      {p.descricao && <p className="mt-1 text-sm">{p.descricao}</p>}
                      {p.resultados.length > 0 && <div className="mt-2 text-sm"><Bullets items={p.resultados} /></div>}
                      {p.fatos?.validadoPor?.length > 0 && (
                        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-approved-bg px-3 py-1 text-xs font-semibold text-approved">
                          <BadgeCheck className="h-4 w-4" aria-hidden="true" /> Validado por {p.fatos.validadoPor.join(", ")}
                        </p>
                      )}
                      {endorsementsOf(p.fatos?.projectId).filter((e) => e.note).map((e, j) => (
                        <blockquote key={j} className="mt-2 border-l-2 border-blue pl-3 text-sm italic text-muted">“{e.note}” <span className="not-italic">— {e.mentor}</span></blockquote>
                      ))}
                      {p.fatos?.licenca && (
                        <p className="mt-2 text-xs text-muted">Licença <a href={p.fatos.licenca.verifyUrl} className="link font-mono-num">{p.fatos.licenca.codigo}</a> · verificar</p>
                      )}
                    </div>
                  ))}
                </div>
              </Section>
            )}
            {c.competencias.length > 0 && (
              <Section title="Competências">
                {c.competencias.map((g) => (
                  <div key={g.grupo}>
                    <p className="text-sm font-semibold">{GROUPS[g.grupo] || g.grupo}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">{g.itens.map((t) => <span key={t} className="rounded-full bg-cloud px-2.5 py-1 text-xs font-medium text-ink">{t}</span>)}</div>
                  </div>
                ))}
              </Section>
            )}
            {c.mentoriasRecebidas.length > 0 && <Section title="Mentorias recebidas"><Bullets items={c.mentoriasRecebidas} /></Section>}
            {c.premiosEEventos.length > 0 && <Section title="Prêmios e eventos"><Bullets items={c.premiosEEventos} /></Section>}
            {c.idiomas.length > 0 && <Section title="Idiomas"><Bullets items={c.idiomas} /></Section>}
            <p className="border-t border-line-soft pt-4 text-xs text-muted">
              Gerado no WitHub só com dados da plataforma e revisado pelo estudante · publicado em {new Date(d.publishedAt).toLocaleDateString("pt-BR")}.
            </p>
          </article>
        )}
      </main>
    </div>
  );
}
