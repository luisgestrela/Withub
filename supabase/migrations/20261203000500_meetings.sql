-- Fase 2 · Agenda e reuniões
-- Link de sala Jitsi em toda reunião e marcação dos lembretes de 24 h e 1 h.

alter table public.project_meetings add column if not exists join_url text;
alter table public.project_meetings add column if not exists reminder_24h_sent_at timestamptz;
alter table public.project_meetings add column if not exists reminder_1h_sent_at timestamptz;

-- A sala usa o id da reunião (uuid aleatório), então o link não é adivinhável.
create or replace function public.meetings_set_join_url()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.join_url := 'https://meet.jit.si/withub-' || new.id::text;
  return new;
end $$;
drop trigger if exists project_meetings_set_join_url on public.project_meetings;
create trigger project_meetings_set_join_url before insert on public.project_meetings
  for each row execute function public.meetings_set_join_url();

update public.project_meetings set join_url = 'https://meet.jit.si/withub-' || id::text where join_url is null;

-- Chamada pelo pg_cron a cada 5 minutos: publica meeting.reminder para as reuniões
-- que entram na janela de 24 h ou de 1 h, uma única vez por janela.
create or replace function public.enqueue_meeting_reminders()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_m record; v_count integer := 0;
begin
  for v_m in
    select id, project_id, starts_at from public.project_meetings
    where status = 'scheduled' and reminder_24h_sent_at is null
      and starts_at > now() + interval '1 hour' and starts_at <= now() + interval '24 hours'
    for update skip locked
  loop
    perform public.emit_event('meeting.reminder', v_m.project_id,
      jsonb_build_object('meetingId', v_m.id, 'window', '24h', 'startsAt', v_m.starts_at));
    update public.project_meetings set reminder_24h_sent_at = now() where id = v_m.id;
    v_count := v_count + 1;
  end loop;
  for v_m in
    select id, project_id, starts_at from public.project_meetings
    where status = 'scheduled' and reminder_1h_sent_at is null
      and starts_at > now() and starts_at <= now() + interval '1 hour'
    for update skip locked
  loop
    perform public.emit_event('meeting.reminder', v_m.project_id,
      jsonb_build_object('meetingId', v_m.id, 'window', '1h', 'startsAt', v_m.starts_at));
    update public.project_meetings set reminder_1h_sent_at = now() where id = v_m.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function public.enqueue_meeting_reminders(), public.meetings_set_join_url() from public, anon, authenticated;
