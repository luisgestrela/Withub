-- Fase 2 · Tarefas agendadas (pg_cron)
-- Cada tarefa só publica um evento na fila; o worker faz o trabalho.
--   lembretes de reunião: a cada 5 minutos
--   resumo semanal por e-mail: segunda-feira 12:00 UTC (9:00 em Brasília)
--   limpeza de arquivos órfãos no Storage: todo dia 06:00 UTC

create extension if not exists pg_cron;

do $$ begin
  perform cron.unschedule(jobname) from cron.job
  where jobname in ('withub-meeting-reminders', 'withub-weekly-digest', 'withub-media-cleanup');
end $$;

select cron.schedule('withub-meeting-reminders', '*/5 * * * *', $$select public.enqueue_meeting_reminders()$$);
select cron.schedule('withub-weekly-digest', '0 12 * * 1', $$select public.emit_event('digest.weekly', null, '{}'::jsonb)$$);
select cron.schedule('withub-media-cleanup', '0 6 * * *', $$select public.emit_event('media.cleanup', null, '{}'::jsonb)$$);
