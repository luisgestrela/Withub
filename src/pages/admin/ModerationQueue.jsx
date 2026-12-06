import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import SocialShell from "../../components/layout/SocialShell";
import Notice from "../../components/ui/Notice";
import * as api from "../../services/api";

const STATUS_TABS = [["open", "Pendentes"], ["hidden", "Ocultos"], ["approved", "Aprovados"], ["all", "Todos"]];
const ENTITY_LABEL = { comment: "Comentário", message: "Mensagem de grupo", project: "Projeto público" };
const CATEGORY_LABEL = { ok: "Sem problema", ofensivo: "Ofensivo", assedio: "Assédio", spam: "Spam", dados_pessoais: "Dados pessoais", outro: "Outro" };
const CONTENT_STATUS = { pending: "Aguardando", approved: "Visível", hidden: "Oculto" };

// Fila de moderação (somente administradores; a rota e as RPCs checam de novo no servidor).
export default function ModerationQueue() {
  const [status, setStatus] = useState("open");
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async (append = false, from = null) => {
    setLoading(true);
    try {
      const page = await api.moderationQueue({ status, cursor: from });
      setItems((prev) => (append ? [...prev, ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (e) { setNotice({ type: "err", text: e.message }); }
    finally { setLoading(false); }
  }, [status]);
  useEffect(() => { load(false, null); }, [load]);

  const decide = async (item, decision) => {
    setBusy(item.id);
    try {
      await api.decideModeration(item.id, decision);
      setNotice({ type: "ok", text: decision === "approve" ? "Conteúdo aprovado e visível." : "Conteúdo mantido oculto." });
      await load(false, null);
    } catch (e) { setNotice({ type: "err", text: e.message }); }
    finally { setBusy(null); }
  };

  return (
    <SocialShell>
      <div className="mb-6">
        <h1 className="page-title">Moderação</h1>
        <p className="page-sub">Conteúdos ocultados pelo classificador e denúncias da comunidade. Nada é apagado: aprove para exibir ou mantenha oculto.</p>
      </div>
      <Notice notice={notice} />
      <div role="tablist" aria-label="Filtrar fila por situação" className="mb-4 flex flex-wrap gap-2">
        {STATUS_TABS.map(([value, label]) => (
          <button key={value} role="tab" type="button" aria-selected={status === value} onClick={() => setStatus(value)}
            className={status === value ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{label}</button>
        ))}
      </div>
      {!loading && items.length === 0 && <p className="card p-8 text-center text-sm text-muted">Nada por aqui.</p>}
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="card-pad">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-cloud px-2 py-0.5 font-medium text-ink">{ENTITY_LABEL[item.entity_type] || item.entity_type}</span>
              <span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700">{CATEGORY_LABEL[item.category] || item.category}</span>
              <span className="text-muted">{item.reported_by ? `Denúncia de ${item.reporter_name || "usuário"}` : "Classificador automático"} · {new Date(item.created_at).toLocaleString("pt-BR")}</span>
              {item.content_status && <span className="ml-auto text-muted">Situação atual: <strong className="text-ink">{CONTENT_STATUS[item.content_status] || item.content_status}</strong></span>}
            </div>
            {item.reason && <p className="mt-2 text-sm text-ink"><span className="font-semibold">Motivo: </span>{item.reason}</p>}
            <blockquote className="mt-2 whitespace-pre-line rounded-lg bg-cloud px-3 py-2 text-sm text-ink">
              {item.content_title && <p className="font-semibold">{item.content_title}</p>}
              {item.content_body || <span className="text-muted">Conteúdo indisponível.</span>}
            </blockquote>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">Autor: {item.author_name || "—"}</span>
              {item.project_id && <Link to={`/projeto/${item.project_id}`} className="text-xs text-blue hover:underline">Abrir projeto</Link>}
              <div className="ml-auto flex gap-2">
                <button type="button" disabled={busy === item.id || item.content_status === "approved"} onClick={() => decide(item, "approve")} className="btn-primary btn-sm">Aprovar</button>
                <button type="button" disabled={busy === item.id || item.content_status === "hidden"} onClick={() => decide(item, "hide")} className="btn-secondary btn-sm">{item.content_status === "approved" ? "Ocultar" : "Manter oculto"}</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {cursor && <button type="button" disabled={loading} onClick={() => load(true, cursor)} className="btn-secondary mt-4">{loading ? "Carregando…" : "Carregar mais"}</button>}
    </SocialShell>
  );
}
