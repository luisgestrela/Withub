import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Calendar, CircleCheck, ClipboardCheck, FileText, MessageCircle, MessageSquare, Repeat2, Settings } from "lucide-react";
import { AppShell } from "../../components/layout/AppShell";
import { mentorNavFor, studentNav } from "../../components/layout/navs";
import { useApi } from "../../services/useApi";
import { markNotificationsRead, myNotifications } from "../../services/api";

const ICON = { comment: MessageCircle, repost: Repeat2, request: ClipboardCheck, decision: CircleCheck, feedback: MessageCircle, status: CircleCheck, update: FileText, meeting: Calendar, message: MessageSquare };

export default function Notifications() {
  const { user } = useApi();
  const [items, setItems] = useState([]);
  useEffect(() => { myNotifications().then(setItems).catch(() => setItems([])); }, [user.id]);
  const unread = items.filter((i) => !i.read).length;
  const mentor = user.role === "mentor";
  return (
    <AppShell nav={mentor ? mentorNavFor(user.id) : studentNav} user={user} subtitle={mentor ? "Mentor" : "Estudante"}>
      <div className="page-head">
        <div><h1 className="page-title">Notificações</h1><p className="page-sub">{unread ? `${unread} não lidas` : "Tudo em dia."}</p></div>
        <div className="flex flex-wrap gap-2">
          <Link to={`${mentor ? "/mentor" : "/aluno"}/notificacoes/preferencias`} className="btn-secondary btn-sm"><Settings className="h-4 w-4" aria-hidden="true" /> Preferências</Link>
          <button onClick={() => markNotificationsRead(items.filter((i) => !i.read).map((i) => i.id)).then(() => myNotifications().then(setItems))} disabled={!unread} className="btn-secondary btn-sm">Marcar todas como lidas</button>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="card p-10 text-center text-sm text-muted">{mentor ? "Solicitações, mensagens e atualizações dos projetos acompanhados aparecerão aqui." : "Quando alguém comentar, repostar ou o mentor avaliar seus projetos, você verá aqui."}</p>
      ) : (
        <ul className="divide-y divide-line-soft card">
          {items.map((i) => {
            const Icon = ICON[i.kind] || Bell;
            const isNew = !i.read;
            return (
              <li key={i.id}>
                <Link to={i.to || "/feed"} onClick={() => markNotificationsRead([i.id])} className={`flex items-start gap-3 px-5 py-4 hover:bg-cloud ${isNew ? "bg-blue-50/40" : ""}`}>
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-blue" />
                  <span className="min-w-0 flex-1"><span className="block text-sm text-ink">{i.text}</span><span className="mt-1 block text-xs text-muted">{new Date(i.at).toLocaleString("pt-BR")}</span></span>
                  {isNew && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-violet" aria-label="Não lida" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}

