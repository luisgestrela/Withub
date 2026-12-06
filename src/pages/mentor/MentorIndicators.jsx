import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "../../components/layout/AppShell";
import { mentorNavFor } from "../../components/layout/navs";
import StatCard from "../../components/ui/StatCard";
import { fmtDate, fmtDuration } from "../../components/mentoring/stages";
import { useApi } from "../../services/useApi";
import { mentorIndicators, STAGE_LABEL } from "../../services/api";

const FORMULAS = [
  ["Projetos acompanhados", "Quantidade de projetos distintos com mentoria aceita, ativa ou encerrada em seu nome."],
  ["Mentorias ativas", "Quantidade de mentorias em que o acompanhamento foi iniciado e ainda não foi encerrado."],
  ["Avaliações realizadas", "Quantidade de decisões registradas por você (aprovações + pedidos de ajustes)."],
  ["Taxa de aprovação", "Aprovações ÷ (aprovações + pedidos de ajustes) nas suas decisões. Sem decisões, não há valor."],
  ["Projetos publicados", "Projetos que você acompanha e que estão com visibilidade pública."],
  ["Tempo médio de resposta", "Média de (data da resposta − data da solicitação) nas solicitações de estudantes que você aceitou ou recusou. Sem respostas, não há valor."],
  ["Tempo médio entre etapas", "Para cada mudança de etapa registrada no histórico da plataforma, o tempo desde a mudança anterior do mesmo projeto (ou desde a criação, na primeira)."],
];

const EMPTY = {
  source: null, refreshedAt: null, platform: null, projectsByStage: [], stageDurations: [], decisions: [],
  indicators: { tracked: 0, activeMentorships: 0, evaluations: 0, published: 0, approvals: 0, adjustmentsRequested: 0, pendingRequests: 0, avgResponseMs: null, approvalRate: null },
};
const STAGE_NAME = { ...STAGE_LABEL, sem_etapa: "Sem etapa", inicio: "Criação" };
const pct = (rate) => (rate === null || rate === undefined ? "—" : `${Math.round(rate * 100)}%`);

export default function MentorIndicators() {
  const { user } = useApi();
  const [data, setData] = useState(EMPTY);
  const [error, setError] = useState("");
  useEffect(() => {
    mentorIndicators().then((d) => { setData({ ...EMPTY, ...d, indicators: { ...EMPTY.indicators, ...d.indicators } }); setError(""); })
      .catch((e) => setError(e.message));
  }, [user.id]);
  const i = data.indicators;
  // Sem a API, a taxa é calculada a partir das contagens ao vivo.
  const approvalRate = i.approvalRate ?? (i.approvals + i.adjustmentsRequested ? i.approvals / (i.approvals + i.adjustmentsRequested) : null);
  const maxStage = Math.max(1, ...data.projectsByStage.map((s) => s.total));

  return (
    <AppShell nav={mentorNavFor(user.id)} user={user} subtitle="Mentor">
      <div className="mb-6">
        <h1 className="page-title">Indicadores de atuação</h1>
        <p className="page-sub">
          Calculados a partir das mentorias, decisões e solicitações registradas na plataforma.
          {data.source === "materialized" && data.refreshedAt && <> Atualizados de hora em hora; última atualização em {new Date(data.refreshedAt).toLocaleString("pt-BR")}.</>}
          {data.source === "live" && <> Calculados agora, direto do banco (servidor de indicadores indisponível).</>}
        </p>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Projetos acompanhados" value={String(i.tracked)} />
        <StatCard label="Mentorias ativas" value={String(i.activeMentorships)} accent="text-blue" />
        <StatCard label="Avaliações realizadas" value={String(i.evaluations)} accent="text-violet" />
        <StatCard label="Taxa de aprovação" value={pct(approvalRate)} accent="text-approved" />
        <StatCard label="Projetos publicados" value={String(i.published)} accent="text-approved" />
        <StatCard label="Ajustes solicitados" value={String(i.adjustmentsRequested)} accent="text-review" />
        <StatCard label="Solicitações pendentes" value={String(i.pendingRequests)} accent="text-blue" />
        <StatCard label="Tempo médio de resposta" value={fmtDuration(i.avgResponseMs)} />
      </div>

      {data.platform && (
        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
          <section className="card-pad" aria-labelledby="ind-stages">
            <h2 id="ind-stages" className="font-display text-lg font-semibold text-ink">Projetos por etapa (plataforma)</h2>
            <ul className="mt-3 space-y-2">
              {data.projectsByStage.map((s) => (
                <li key={s.stage} className="grid grid-cols-[9rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm">
                  <span className="text-ink">{STAGE_NAME[s.stage] || s.stage}</span>
                  <span className="h-2 rounded-full bg-cloud" aria-hidden="true"><span className="block h-2 rounded-full bg-blue" style={{ width: `${(s.total / maxStage) * 100}%` }} /></span>
                  <span className="text-right font-semibold text-ink">{s.total}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted">Taxa de aprovação da plataforma</dt><dd className="font-semibold text-ink">{pct(data.platform.approvalRate)}</dd></div>
              <div><dt className="text-xs text-muted">Mentorias ativas por mentor (média)</dt><dd className="font-semibold text-ink">{data.platform.avgActivePerMentor ?? "—"}</dd></div>
            </dl>
          </section>
          <section className="card-pad" aria-labelledby="ind-durations">
            <h2 id="ind-durations" className="font-display text-lg font-semibold text-ink">Tempo médio entre etapas (plataforma)</h2>
            {data.stageDurations.length === 0 ? <p className="mt-3 text-sm text-muted">Ainda não há mudanças de etapa registradas.</p> : (
              <table className="mt-3 w-full text-sm">
                <thead><tr className="text-left text-xs text-muted"><th scope="col" className="pb-1 font-medium">De → para</th><th scope="col" className="pb-1 text-right font-medium">Tempo médio</th><th scope="col" className="pb-1 text-right font-medium">Casos</th></tr></thead>
                <tbody className="divide-y divide-line-soft">
                  {data.stageDurations.map((d) => (
                    <tr key={`${d.from}-${d.to}`}>
                      <td className="py-1.5 text-ink">{STAGE_NAME[d.from] || d.from} → {STAGE_NAME[d.to] || d.to}</td>
                      <td className="py-1.5 text-right text-ink">{fmtDuration(d.avgSeconds === null ? null : d.avgSeconds * 1000)}</td>
                      <td className="py-1.5 text-right text-muted">{d.samples}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card-pad" aria-labelledby="ind-hist">
          <h2 id="ind-hist" className="font-display text-lg font-semibold text-ink">Histórico de avaliações</h2>
          {data.decisions.length === 0 ? <p className="mt-3 text-sm text-muted">{data.source === "live" ? "O histórico aparece quando o servidor de indicadores está disponível." : "Você ainda não registrou nenhuma decisão."}</p> : (
            <ul className="mt-3 divide-y divide-line-soft">
              {data.decisions.map((d) => (
                <li key={d.id} className="flex items-start justify-between gap-2 py-3">
                  <div>
                    <Link to={`/mentor/projetos/${d.projectId}`} className="text-sm font-semibold text-ink hover:text-blue">{d.title}</Link>
                    <p className="text-xs text-muted">{d.student} · {fmtDate(d.at)}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${d.to === "approved" ? "bg-approved-bg text-approved" : "bg-review-bg text-review"}`}>{d.to === "approved" ? "Aprovado" : "Ajustes solicitados"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card-pad" aria-labelledby="ind-formulas">
          <h2 id="ind-formulas" className="font-display text-lg font-semibold text-ink">Como cada indicador é calculado</h2>
          <dl className="mt-3 space-y-3">
            {FORMULAS.map(([t, f]) => <div key={t}><dt className="text-sm font-semibold text-ink">{t}</dt><dd className="text-xs text-muted">{f}</dd></div>)}
          </dl>
        </section>
      </div>
    </AppShell>
  );
}
