import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Loader2, Save, Send, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { AppShell } from "../../components/layout/AppShell";
import { studentNav } from "../../components/layout/navs";
import Notice from "../../components/ui/Notice";
import QrCode from "../../components/ui/QrCode";
import ImportPanel from "../../components/portfolio/ImportPanel";
import { ItemEditor, ItemList, SectionHeader } from "../../components/portfolio/SectionEditor";
import { useApi } from "../../services/useApi";
import {
  acceptAiConsent, deletePortfolio, generatePortfolio, loadPortfolioOverview, loadVersion, portfolioAvailable,
  publishVersion, regenerateSection, saveVersion, UNAVAILABLE,
} from "../../services/portfolio";

const SECTION_TITLES = {
  resumo: "Resumo", formacao: "Formação", projetos: "Projetos", competencias: "Competências",
  mentoriasRecebidas: "Mentorias recebidas", premiosEEventos: "Prêmios e eventos", idiomas: "Idiomas",
};
const GROUPS = { tecnicas: "Técnicas", conhecimentos: "Conhecimentos", tecnologias: "Tecnologias" };

// /aluno/portfolio: gerar, revisar por seções (com a fonte de cada item), publicar e excluir.
export default function Portfolio() {
  const { user } = useApi();
  const [overview, setOverview] = useState(null);
  const [version, setVersion] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState("");
  const [consentChecked, setConsentChecked] = useState(false);
  const [publishForm, setPublishForm] = useState({ visibility: "link", slug: "" });
  const [published, setPublished] = useState(null);

  const refreshOverview = useCallback(async () => {
    const data = await loadPortfolioOverview();
    setOverview(data);
    setPublishForm((f) => ({ ...f, slug: f.slug || data.portfolio?.slug || "" }));
    return data;
  }, []);

  const openVersion = useCallback(async (id) => {
    const v = await loadVersion(id);
    setVersion(v);
    setDraft(v.content);
    setDirty(false);
    return v;
  }, []);

  useEffect(() => {
    if (!portfolioAvailable) return undefined;
    let active = true;
    Promise.resolve()
      .then(() => refreshOverview())
      .then((data) => (active && data.latestVersion ? openVersion(data.latestVersion.id) : null))
      .catch((e) => { if (active) setNotice({ type: "err", text: e.message }); });
    return () => { active = false; };
  }, [user.id, refreshOverview, openVersion]);

  // Enquanto a IA trabalha, consulta o status a cada 3 s.
  const working = version && (version.status === "generating" || version.pending_section);
  useEffect(() => {
    if (!working) return undefined;
    const timer = setInterval(() => {
      loadVersion(version.id).then((v) => {
        if (v.status === "generating" || v.pending_section) return;
        setVersion(v); setDraft(v.content); setDirty(false);
        if (v.status === "failed") setNotice({ type: "err", text: `A geração falhou: ${v.error || "tente de novo."}` });
        else if (v.error) setNotice({ type: "err", text: v.error });
        else setNotice({ type: "ok", text: "Rascunho pronto. Revise cada item antes de publicar." });
        refreshOverview().catch(() => {});
      }).catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [working, version?.id, refreshOverview]);

  const sources = useMemo(() => new Map((version?.sources || []).map((s) => [s.id, s])), [version]);
  const readOnly = !version || version.status !== "draft" || Boolean(version.pending_section);
  const update = (patch) => { setDraft((d) => ({ ...d, ...patch })); setDirty(true); };
  const act = async (key, fn) => {
    setBusy(key); setNotice(null);
    try { return await fn(); } catch (e) { setNotice({ type: "err", text: e.message }); return null; } finally { setBusy(""); }
  };

  const consent = () => act("consent", async () => { await acceptAiConsent(); await refreshOverview(); });
  const generate = () => act("generate", async () => {
    const r = await generatePortfolio();
    await openVersion(r.versionId);
    await refreshOverview();
    setNotice(r.reused ? { type: "ok", text: "Seus dados não mudaram desde a última geração: mostramos a versão existente, sem gastar uma geração." } : null);
  });
  const save = () => act("save", async () => { await saveVersion(version.id, draft); setDirty(false); setNotice({ type: "ok", text: "Alterações salvas." }); });
  const regenerate = (section) => act(`regen-${section}`, async () => {
    if (dirty) await saveVersion(version.id, draft);
    await regenerateSection(version.id, section);
    setVersion((v) => ({ ...v, pending_section: section }));
    setNotice({ type: "ok", text: `Regenerando "${SECTION_TITLES[section]}"…` });
  });
  const publish = () => act("publish", async () => {
    if (dirty) await saveVersion(version.id, draft);
    const r = await publishVersion(version.id, { visibility: publishForm.visibility, slug: publishForm.slug.trim() || undefined });
    setPublished(r);
    await openVersion(version.id);
    await refreshOverview();
    setNotice({ type: "ok", text: "Portfólio publicado." });
  });
  const remove = () => {
    if (!window.confirm("Excluir o portfólio, todas as versões e os arquivos gerados? Esta ação não pode ser desfeita.")) return;
    act("delete", async () => { await deletePortfolio(); setVersion(null); setDraft(null); setPublished(null); await refreshOverview(); setNotice({ type: "ok", text: "Portfólio excluído." }); });
  };

  const pageUrl = overview?.portfolio?.publishedVersionId ? `${window.location.origin}/p/${overview.portfolio.slug}` : null;
  const usage = overview?.usageToday;

  return (
    <AppShell nav={studentNav} user={user}>
      <div className="page-head">
        <div>
          <p className="eyebrow mb-2">Portfólio acadêmico</p>
          <h1 className="page-title">Meu portfólio</h1>
          <p className="page-sub">Um currículo no estilo Lattes, montado só com dados reais do WitHub. Você revisa tudo antes de publicar.</p>
        </div>
        {usage && <p className="text-xs text-muted">Hoje: {usage.generate}/{usage.generateLimit} gerações · {usage.section}/{usage.sectionLimit} regenerações de seção</p>}
      </div>
      <Notice notice={notice} />

      {!portfolioAvailable && <p className="card p-8 text-center text-sm text-muted">{UNAVAILABLE}</p>}
      {portfolioAvailable && !overview && !notice && <p className="card p-8 text-center text-sm text-muted" role="status">Carregando…</p>}

      {overview && !overview.hasConsent && (
        <section className="card-pad max-w-2xl" aria-labelledby="consent-title">
          <h2 id="consent-title" className="flex items-center gap-2 font-display text-lg font-semibold text-ink"><ShieldCheck className="h-5 w-5 text-blue" aria-hidden="true" /> Antes de começar</h2>
          <p className="mt-2 text-sm text-muted">Para montar o rascunho, enviamos a um serviço de IA os dados do seu perfil e dos seus projetos no WitHub: nome, formação, projetos, contribuições, tags, licenças, mentorias e feedbacks compartilhados. Não enviamos seu e-mail, notas privadas de mentores nem arquivos restritos. O portfólio começa privado e só fica público se você publicar.</p>
          <label className="mt-4 flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} className="mt-0.5 h-4 w-4" />
            Concordo com o tratamento dos meus dados por IA para gerar o portfólio.
          </label>
          <button type="button" onClick={consent} disabled={!consentChecked || busy === "consent"} className="btn-primary mt-4">{busy === "consent" ? "Registrando…" : "Aceitar e continuar"}</button>
        </section>
      )}

      {overview?.hasConsent && !version && (
        <section className="card flex flex-col items-center gap-3 p-10 text-center">
          <Sparkles className="h-8 w-8 text-blue" aria-hidden="true" />
          <h2 className="font-display text-xl font-semibold text-ink">Seu portfólio ainda não existe</h2>
          <p className="max-w-md text-sm text-muted">Geramos um rascunho a partir dos seus projetos, contribuições e mentorias. Cada item mostra de onde veio.</p>
          <button type="button" onClick={generate} disabled={busy === "generate"} className="btn-primary">{busy === "generate" ? "Enviando…" : "Gerar meu portfólio"}</button>
        </section>
      )}

      {version && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-6">
            {working && (
              <p className="card flex items-center gap-3 p-4 text-sm text-ink" role="status">
                <Loader2 className="h-5 w-5 animate-spin text-blue" aria-hidden="true" />
                {version.status === "generating" ? "Gerando o rascunho com IA. Isso leva cerca de um minuto…" : `Regenerando "${SECTION_TITLES[version.pending_section]}"…`}
              </p>
            )}
            {version.status === "failed" && (
              <div className="card p-6 text-sm">
                <p className="text-ink">A última geração falhou{version.error ? `: ${version.error}` : "."}</p>
                <button type="button" onClick={generate} disabled={busy === "generate"} className="btn-primary btn-sm mt-3">Tentar de novo</button>
              </div>
            )}
            {version.status === "published" && (
              <p className="card p-4 text-sm text-muted">Esta versão está publicada e não pode mais ser editada. Para uma nova versão, atualize seus dados ou importe novas fontes e gere de novo.</p>
            )}

            {draft && version.status !== "generating" && (
              <>
                <section className="card-pad">
                  <SectionHeader title="Resumo" onRegenerate={readOnly ? null : () => regenerate("resumo")} regenerating={busy === "regen-resumo"} />
                  {draft.resumo
                    ? <ItemEditor item={draft.resumo} index={0} total={1} sources={sources} readOnly={readOnly} label="Resumo" onChange={(resumo) => update({ resumo })} />
                    : <p className="text-sm text-muted">Sem resumo com fonte válida. Tente regenerar a seção.</p>}
                </section>

                {["formacao"].map((key) => (
                  <section key={key} className="card-pad">
                    <SectionHeader title={SECTION_TITLES[key]} onRegenerate={readOnly ? null : () => regenerate(key)} regenerating={busy === `regen-${key}`} />
                    <ItemList items={draft[key] || []} sources={sources} readOnly={readOnly} label={SECTION_TITLES[key]} onChange={(items) => update({ [key]: items })} />
                  </section>
                ))}

                <section className="card-pad">
                  <SectionHeader title="Projetos" onRegenerate={readOnly ? null : () => regenerate("projetos")} regenerating={busy === "regen-projetos"} />
                  {(draft.projetos || []).length === 0 && <p className="text-sm text-muted">Nenhum projeto com fonte válida.</p>}
                  <div className="space-y-4">
                    {(draft.projetos || []).map((p, i) => {
                      const setProject = (patch) => update({ projetos: draft.projetos.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                      return (
                        <div key={p.projectSourceId} className={`rounded-2xl border p-4 ${p.hidden ? "border-dashed border-line bg-cloud" : "border-line-soft"}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-semibold text-ink">{p.titulo}</h3>
                            {!readOnly && (
                              <label className="flex items-center gap-2 text-xs text-muted">
                                <input type="checkbox" checked={!p.hidden} onChange={(e) => setProject({ hidden: !e.target.checked })} /> Mostrar no portfólio
                              </label>
                            )}
                          </div>
                          {p.fatos?.visibilidade && p.fatos.visibilidade !== "public" && <p className="mt-1 text-xs text-muted">Projeto não publicado no feed: começa oculto. Mostre só se quiser.</p>}
                          {p.fatos?.validadoPor?.length > 0 && <p className="mt-2 inline-flex rounded-full bg-approved-bg px-2.5 py-0.5 text-xs font-semibold text-approved">Validado por {p.fatos.validadoPor.join(", ")}</p>}
                          <div className="mt-3 space-y-3">
                            <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Papel</p>{p.papel && <ItemEditor item={p.papel} index={0} total={1} sources={sources} readOnly={readOnly} label={`Papel em ${p.titulo}`} onChange={(papel) => setProject({ papel })} />}</div>
                            <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Descrição</p>{p.descricao ? <ItemEditor item={p.descricao} index={0} total={1} sources={sources} readOnly={readOnly} label={`Descrição de ${p.titulo}`} onChange={(descricao) => setProject({ descricao })} /> : <p className="text-sm text-muted">Sem descrição com fonte válida.</p>}</div>
                            <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Resultados</p><ItemList items={p.resultados || []} sources={sources} readOnly={readOnly} label={`Resultado de ${p.titulo}`} onChange={(resultados) => setProject({ resultados })} /></div>
                          </div>
                          {p.fatos?.licenca && <p className="mt-3 text-xs text-muted">Licença <Link to={`/verificar/${p.fatos.licenca.codigo}`} className="link font-mono-num">{p.fatos.licenca.codigo}</Link> ({p.fatos.licenca.status === "issued" ? "válida" : p.fatos.licenca.status === "revoked" ? "revogada" : "provisória"})</p>}
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="card-pad">
                  <SectionHeader title="Competências" onRegenerate={readOnly ? null : () => regenerate("competencias")} regenerating={busy === "regen-competencias"} />
                  {(draft.competencias || []).length === 0 && <p className="text-sm text-muted">Sem competências com fonte válida.</p>}
                  <div className="space-y-4">
                    {(draft.competencias || []).map((g, gi) => (
                      <div key={g.grupo}>
                        <p className="mb-2 text-sm font-semibold text-ink">{GROUPS[g.grupo] || g.grupo}</p>
                        <ItemList items={g.itens} sources={sources} readOnly={readOnly} label={GROUPS[g.grupo]} onChange={(itens) => update({ competencias: draft.competencias.map((x, j) => (j === gi ? { ...x, itens } : x)) })} />
                      </div>
                    ))}
                  </div>
                </section>

                {["mentoriasRecebidas", "premiosEEventos", "idiomas"].map((key) => (
                  <section key={key} className="card-pad">
                    <SectionHeader title={SECTION_TITLES[key]} onRegenerate={readOnly ? null : () => regenerate(key)} regenerating={busy === `regen-${key}`} />
                    <ItemList items={draft[key] || []} sources={sources} readOnly={readOnly} label={SECTION_TITLES[key]} onChange={(items) => update({ [key]: items })} />
                  </section>
                ))}
              </>
            )}
          </div>

          <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
            {!readOnly && (
              <div className="card-pad">
                <button type="button" onClick={save} disabled={!dirty || busy === "save"} className="btn-secondary w-full"><Save className="h-4 w-4" aria-hidden="true" /> {busy === "save" ? "Salvando…" : dirty ? "Salvar alterações" : "Tudo salvo"}</button>
              </div>
            )}
            {version.status === "draft" && (
              <form className="card-pad space-y-3" onSubmit={(e) => { e.preventDefault(); publish(); }} aria-labelledby="publish-title">
                <h2 id="publish-title" className="font-display text-base font-semibold text-ink">Publicar</h2>
                <fieldset className="space-y-1.5 text-sm">
                  <legend className="sr-only">Quem pode ver</legend>
                  <label className="flex items-start gap-2"><input type="radio" name="vis" checked={publishForm.visibility === "link"} onChange={() => setPublishForm((f) => ({ ...f, visibility: "link" }))} className="mt-1" /> <span><b>Só com o link</b><br /><span className="text-xs text-muted">Não aparece em buscadores.</span></span></label>
                  <label className="flex items-start gap-2"><input type="radio" name="vis" checked={publishForm.visibility === "public"} onChange={() => setPublishForm((f) => ({ ...f, visibility: "public" }))} className="mt-1" /> <span><b>Público</b><br /><span className="text-xs text-muted">Pode aparecer em buscadores.</span></span></label>
                </fieldset>
                <div>
                  <label htmlFor="pf-slug" className="text-xs font-semibold text-muted">Endereço</label>
                  <div className="mt-1 flex items-center rounded-lg border border-line text-sm"><span className="pl-2 text-muted">/p/</span><input id="pf-slug" value={publishForm.slug} onChange={(e) => setPublishForm((f) => ({ ...f, slug: e.target.value.toLowerCase() }))} pattern="[a-z0-9\-]{3,60}" className="h-9 min-w-0 flex-1 rounded-r-lg px-1 outline-none" /></div>
                </div>
                <p className="text-xs text-muted">A versão publicada fica congelada. Itens ocultos não aparecem.</p>
                <button type="submit" disabled={Boolean(working) || busy === "publish"} className="btn-primary w-full"><Send className="h-4 w-4" aria-hidden="true" /> {busy === "publish" ? "Publicando…" : "Publicar versão"}</button>
              </form>
            )}
            {pageUrl && (
              <div className="card-pad space-y-3 text-sm">
                <h2 className="font-display text-base font-semibold text-ink">Portfólio publicado</h2>
                <div className="flex justify-center"><QrCode value={pageUrl} size={120} label="QR code do portfólio publicado" /></div>
                <a href={pageUrl} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 break-all">{pageUrl} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
                {(published?.shareUrl || overview.shareUrl) && <p className="text-xs text-muted">Para redes sociais, compartilhe: <span className="break-all font-mono-num">{published?.shareUrl || overview.shareUrl}</span></p>}
              </div>
            )}
            {overview?.hasConsent && version.status !== "generating" && (
              <div className="card-pad space-y-2">
                <button type="button" onClick={generate} disabled={busy === "generate" || Boolean(working)} className="btn-secondary w-full"><Sparkles className="h-4 w-4" aria-hidden="true" /> Gerar de novo</button>
                <p className="text-xs text-muted">Se seus dados não mudaram, mostramos a versão atual sem gastar uma geração.</p>
              </div>
            )}
            <button type="button" onClick={remove} disabled={busy === "delete"} className="btn w-full border border-red-200 text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" aria-hidden="true" /> Excluir portfólio</button>
          </aside>
        </div>
      )}

      {overview?.hasConsent && (
        <div className="mt-6"><ImportPanel imports={overview.imports || []} onChanged={refreshOverview} onNotice={setNotice} /></div>
      )}
    </AppShell>
  );
}
