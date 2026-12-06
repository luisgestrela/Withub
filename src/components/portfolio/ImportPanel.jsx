import { useRef, useState } from "react";
import { FileText, FolderGit2, GraduationCap, Trash2 } from "lucide-react";
import { importCertificate, importGithub, importLattes, removeImportedSource } from "../../services/portfolio";

// Importações opcionais: XML do Lattes, repositórios públicos do GitHub e certificados em PDF.
// Cada item importado vira uma fonte; entra no portfólio na próxima geração.
export default function ImportPanel({ imports, onChanged, onNotice }) {
  const lattesRef = useRef(null);
  const certRef = useRef(null);
  const [github, setGithub] = useState("");
  const [busy, setBusy] = useState("");

  const run = async (key, fn, ok) => {
    setBusy(key);
    try { const r = await fn(); onNotice({ type: "ok", text: ok(r) }); await onChanged(); }
    catch (e) { onNotice({ type: "err", text: e.message }); }
    finally { setBusy(""); }
  };
  const onLattes = (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { onNotice({ type: "err", text: "O XML do Lattes passa de 2 MB." }); return; }
    run("lattes", async () => importLattes(await file.text()), (r) => `${r.imported} itens importados do Lattes.`);
  };
  const onCertificate = (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { onNotice({ type: "err", text: "O certificado passa de 5 MB." }); return; }
    run("cert", () => importCertificate(file), () => "Certificado importado.");
  };

  return (
    <section className="card-pad" aria-labelledby="imports-title">
      <h2 id="imports-title" className="font-display text-lg font-semibold text-ink">Importar mais fontes (opcional)</h2>
      <p className="mt-1 text-sm text-muted">O que você importa só entra no portfólio quando você gerar de novo.</p>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-line-soft p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink"><GraduationCap className="h-4 w-4 text-blue" aria-hidden="true" /> Currículo Lattes</p>
          <p className="mt-1 text-xs text-muted">XML exportado da Plataforma Lattes (formação, produções, prêmios e idiomas). Até 2 MB.</p>
          <input ref={lattesRef} type="file" accept=".xml,application/xml,text/xml" className="hidden" onChange={(e) => { onLattes(e.target.files[0]); e.target.value = ""; }} />
          <button type="button" onClick={() => lattesRef.current?.click()} disabled={busy === "lattes"} className="btn-secondary btn-sm mt-3">{busy === "lattes" ? "Importando…" : "Enviar XML"}</button>
        </div>
        <form className="rounded-xl border border-line-soft p-3" onSubmit={(e) => { e.preventDefault(); if (github.trim()) run("github", () => importGithub(github.trim()), (r) => `${r.imported} repositórios públicos importados.`); }}>
          <label htmlFor="gh-user" className="flex items-center gap-2 text-sm font-semibold text-ink"><FolderGit2 className="h-4 w-4 text-blue" aria-hidden="true" /> GitHub</label>
          <p className="mt-1 text-xs text-muted">Só repositórios públicos. Não pedimos sua senha nem token.</p>
          <div className="mt-3 flex gap-2">
            <input id="gh-user" value={github} onChange={(e) => setGithub(e.target.value)} placeholder="seu-usuario" maxLength={39} className="h-9 min-w-0 flex-1 rounded-lg border border-line px-3 text-sm" />
            <button type="submit" disabled={busy === "github" || !github.trim()} className="btn-secondary btn-sm">{busy === "github" ? "…" : "Importar"}</button>
          </div>
        </form>
        <div className="rounded-xl border border-line-soft p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink"><FileText className="h-4 w-4 text-blue" aria-hidden="true" /> Certificados</p>
          <p className="mt-1 text-xs text-muted">PDF com texto (não escaneado). Até 5 MB cada.</p>
          <input ref={certRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { onCertificate(e.target.files[0]); e.target.value = ""; }} />
          <button type="button" onClick={() => certRef.current?.click()} disabled={busy === "cert"} className="btn-secondary btn-sm mt-3">{busy === "cert" ? "Importando…" : "Enviar PDF"}</button>
        </div>
      </div>
      {imports.length > 0 && (
        <ul className="mt-4 divide-y divide-line-soft rounded-xl border border-line-soft">
          {imports.map((s) => (
            <li key={s.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-ink">{s.label}</span>
              <button type="button" onClick={() => run(`rm-${s.id}`, () => removeImportedSource(s.id), () => "Fonte removida.")} aria-label={`Remover ${s.label}`} className="rounded-md p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
