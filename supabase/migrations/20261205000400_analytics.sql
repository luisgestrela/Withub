-- Fase 3B · Indicadores (views materializadas)
-- Atualizadas de hora em hora: o pg_cron publica "analytics.refresh" e o worker chama
-- refresh_analytics() (mesmo padrão das tarefas agendadas da Fase 2).
-- Nenhuma view aqui é lida pelo navegador: a API filtra pelo mentor logado (linha própria)
-- e só expõe agregados da plataforma que não identificam ninguém.

-- Projetos por etapa (plataforma).
drop materialized view if exists public.analytics_projects_by_stage;
create materialized view public.analytics_projects_by_stage as
select coalesce(p.stage::text, 'sem_etapa') as stage, count(*)::int as total, now() as refreshed_at
from public.projects p
where p.deleted_at is null
group by 1;
create unique index analytics_projects_by_stage_key on public.analytics_projects_by_stage(stage);

-- Tempo médio entre etapas (plataforma): cada mudança de etapa registrada no histórico,
-- medida desde a mudança anterior do mesmo projeto (ou desde a criação, na primeira).
drop materialized view if exists public.analytics_stage_durations;
create materialized view public.analytics_stage_durations as
with transitions as (
  select h.from_stage, h.to_stage, h.occurred_at,
         lag(h.occurred_at) over (partition by h.project_id order by h.occurred_at, h.id) as previous_at,
         p.created_at
  from public.project_history h
  join public.projects p on p.id = h.project_id and p.deleted_at is null
  where h.to_stage is not null
)
select coalesce(t.from_stage::text, 'inicio') as from_stage, t.to_stage::text as to_stage,
       count(*)::int as samples,
       round(avg(extract(epoch from (t.occurred_at - coalesce(t.previous_at, t.created_at)))))::bigint as avg_seconds,
       now() as refreshed_at
from transitions t
group by 1, 2;
create unique index analytics_stage_durations_key on public.analytics_stage_durations(from_stage, to_stage);

-- Indicadores por mentor (cada mentor só lê a própria linha, pela API).
drop materialized view if exists public.analytics_mentor_indicators;
create materialized view public.analytics_mentor_indicators as
with links as (
  select m.mentor_id,
         count(distinct m.project_id) filter (where m.status in ('accepted', 'active', 'ended'))::int as tracked,
         count(*) filter (where m.status = 'active')::int as active_mentorships,
         count(*) filter (where m.status in ('accepted', 'active'))::int as open_mentorships,
         count(*) filter (where m.status = 'requested' and m.initiator = 'student')::int as pending_requests,
         count(*) filter (where m.initiator = 'student' and m.responded_at is not null)::int as answered_requests,
         round(avg(extract(epoch from (m.responded_at - m.requested_at)) * 1000)
               filter (where m.initiator = 'student' and m.responded_at is not null))::bigint as avg_response_ms
  from public.mentorships m
  group by m.mentor_id
), decisions as (
  select h.author_id as mentor_id,
         count(*)::int as evaluations,
         count(*) filter (where h.to_stage = 'approved')::int as approvals,
         count(*) filter (where h.to_stage = 'adjustments')::int as adjustments_requested
  from public.project_history h
  where h.kind = 'decision' and h.author_id is not null
  group by h.author_id
), published as (
  select m.mentor_id, count(distinct p.id)::int as published
  from public.mentorships m
  join public.projects p on p.id = m.project_id and p.deleted_at is null and p.visibility = 'public'
  where m.status in ('accepted', 'active', 'ended')
  group by m.mentor_id
)
select pr.id as mentor_id,
       coalesce(l.tracked, 0) as tracked,
       coalesce(l.active_mentorships, 0) as active_mentorships,
       coalesce(l.open_mentorships, 0) as open_mentorships,
       coalesce(d.evaluations, 0) as evaluations,
       coalesce(pb.published, 0) as published,
       coalesce(d.approvals, 0) as approvals,
       coalesce(d.adjustments_requested, 0) as adjustments_requested,
       case when coalesce(d.approvals, 0) + coalesce(d.adjustments_requested, 0) = 0 then null
            else round(d.approvals::numeric / (d.approvals + d.adjustments_requested), 4) end as approval_rate,
       coalesce(l.pending_requests, 0) as pending_requests,
       coalesce(l.answered_requests, 0) as answered_requests,
       l.avg_response_ms,
       now() as refreshed_at
from public.profiles pr
left join links l on l.mentor_id = pr.id
left join decisions d on d.mentor_id = pr.id
left join published pb on pb.mentor_id = pr.id
where pr.role = 'mentor';
create unique index analytics_mentor_indicators_key on public.analytics_mentor_indicators(mentor_id);

-- Agregados da plataforma (uma linha): taxa de aprovação e mentorias ativas por mentor.
drop materialized view if exists public.analytics_platform;
create materialized view public.analytics_platform as
select 1 as id,
       (select count(*) from public.projects where deleted_at is null)::int as total_projects,
       (select count(*) from public.profiles where role = 'mentor')::int as total_mentors,
       (select count(*) from public.mentorships where status = 'active')::int as active_mentorships,
       (select round(count(*)::numeric / nullif((select count(*) from public.profiles where role = 'mentor'), 0), 2)
          from public.mentorships where status = 'active') as avg_active_per_mentor,
       (select round(count(*) filter (where to_stage = 'approved')::numeric
                     / nullif(count(*) filter (where to_stage in ('approved', 'adjustments')), 0), 4)
          from public.project_history where kind = 'decision') as approval_rate,
       now() as refreshed_at;
create unique index analytics_platform_key on public.analytics_platform(id);

revoke all on public.analytics_projects_by_stage, public.analytics_stage_durations,
  public.analytics_mentor_indicators, public.analytics_platform from public, anon, authenticated;
grant select on public.analytics_projects_by_stage, public.analytics_stage_durations,
  public.analytics_mentor_indicators, public.analytics_platform to service_role;

-- Atualização sem travar leituras (concurrently exige os índices únicos acima).
create or replace function public.refresh_analytics()
returns timestamptz language plpgsql security definer set search_path = public, pg_temp as $$
begin
  refresh materialized view concurrently public.analytics_projects_by_stage;
  refresh materialized view concurrently public.analytics_stage_durations;
  refresh materialized view concurrently public.analytics_mentor_indicators;
  refresh materialized view concurrently public.analytics_platform;
  return now();
end $$;
revoke all on function public.refresh_analytics() from public, anon, authenticated;
grant execute on function public.refresh_analytics() to service_role;

do $$ begin
  perform cron.unschedule(jobname) from cron.job where jobname = 'withub-analytics-refresh';
end $$;
select cron.schedule('withub-analytics-refresh', '0 * * * *', $$select public.emit_event('analytics.refresh', null, '{}'::jsonb)$$);
