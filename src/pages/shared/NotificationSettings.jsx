import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BellRing, Mail, MonitorSmartphone } from "lucide-react";
import { AppShell } from "../../components/layout/AppShell";
import { mentorNavFor, studentNav } from "../../components/layout/navs";
import Notice from "../../components/ui/Notice";
import { useApi } from "../../services/useApi";
import { loadNotificationPreferences, saveNotificationPreferences } from "../../services/notifications";
import { currentPushSubscription, disablePush, enablePush, pushSupported } from "../../services/push";

// Preferências de notificação: por tipo de aviso, escolhe e-mail e push.
// Dentro do site o aviso é sempre mostrado.
export default function NotificationSettings() {
  const { user } = useApi();
  const mentor = user.role === "mentor";
  const base = mentor ? "/mentor" : "/aluno";
  const [data, setData] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState("");
  const [pushOn, setPushOn] = useState(false);

  useEffect(() => {
    let active = true;
    loadNotificationPreferences().then((d) => { if (active) setData(d); }).catch((e) => { if (active) setNotice({ type: "err", text: e.message }); });
    currentPushSubscription().then((sub) => { if (active) setPushOn(Boolean(sub)); }).catch(() => {});
    return () => { active = false; };
  }, [user.id]);

  const toggle = async (kind, channel, enabled) => {
    setSaving(`${kind}:${channel}`);
    setNotice(null);
    try {
      // Ligar push pela primeira vez pede a permissão do navegador.
      if (channel === "push" && enabled && !pushOn) {
        await enablePush(data?.push?.publicKey || undefined);
        setPushOn(true);
      }
      const result = await saveNotificationPreferences([{ kind, channel, enabled }]);
      setData((d) => ({ ...d, kinds: result.kinds }));
    } catch (e) {
      setNotice({ type: "err", text: e.message });
    } finally {
      setSaving("");
    }
  };

  const turnOffPushHere = async () => {
    try { await disablePush(); setPushOn(false); setNotice({ type: "ok", text: "Notificações push desativadas neste navegador." }); }
    catch (e) { setNotice({ type: "err", text: e.message }); }
  };

  const pushAvailable = pushSupported() && (data?.push?.available ?? false);

  return (
    <AppShell nav={mentor ? mentorNavFor(user.id) : studentNav} user={user}>
      <Link to={`${base}/notificacoes`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-blue"><ArrowLeft className="h-4 w-4" /> Voltar às notificações</Link>
      <div className="page-head">
        <div>
          <h1 className="page-title">Preferências de notificação</h1>
          <p className="page-sub">Escolha como quer ser avisado. Os avisos sempre aparecem dentro do WitHub.</p>
        </div>
      </div>
      <Notice notice={notice} />
      {!data ? (
        <p className="card p-8 text-center text-sm text-muted" role="status">Carregando preferências…</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <caption className="sr-only">Canais de aviso por tipo de notificação</caption>
            <thead className="border-b border-line-soft text-xs uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-semibold">Tipo de aviso</th>
                <th scope="col" className="px-3 py-3 font-semibold"><span className="inline-flex items-center gap-1.5"><MonitorSmartphone className="h-4 w-4" aria-hidden="true" /> No site</span></th>
                <th scope="col" className="px-3 py-3 font-semibold"><span className="inline-flex items-center gap-1.5"><Mail className="h-4 w-4" aria-hidden="true" /> E-mail</span></th>
                <th scope="col" className="px-3 py-3 font-semibold"><span className="inline-flex items-center gap-1.5"><BellRing className="h-4 w-4" aria-hidden="true" /> Push</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {data.kinds.map((k) => (
                <tr key={k.kind}>
                  <th scope="row" className="px-5 py-4 font-medium text-ink">{k.label}</th>
                  <td className="px-3 py-4"><input type="checkbox" checked disabled aria-label={`${k.label}: no site (sempre ligado)`} className="h-5 w-5 accent-navy" /></td>
                  <td className="px-3 py-4">
                    <input type="checkbox" checked={k.email} disabled={saving === `${k.kind}:email`} onChange={(e) => toggle(k.kind, "email", e.target.checked)} aria-label={`${k.label}: e-mail`} className="h-5 w-5 cursor-pointer accent-navy" />
                  </td>
                  <td className="px-3 py-4">
                    {k.kind === "digest"
                      ? <span className="text-xs text-muted">Só por e-mail</span>
                      : <input type="checkbox" checked={k.push} disabled={!pushAvailable || saving === `${k.kind}:push`} onChange={(e) => toggle(k.kind, "push", e.target.checked)} aria-label={`${k.label}: push`} className="h-5 w-5 cursor-pointer accent-navy disabled:cursor-not-allowed" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-5 space-y-2 text-sm text-muted">
        <p>Para não lotar sua caixa de entrada, enviamos no máximo um e-mail de cada tipo por hora; o restante entra no resumo semanal.</p>
        {!pushSupported() && <p>Este navegador não aceita notificações push.</p>}
        {pushSupported() && data && !data.push?.available && <p>As notificações push ainda não foram configuradas no servidor.</p>}
        {pushOn && <button type="button" onClick={turnOffPushHere} className="btn-secondary btn-sm">Desativar push neste navegador</button>}
      </div>
    </AppShell>
  );
}
