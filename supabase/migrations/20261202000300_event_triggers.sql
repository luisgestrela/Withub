-- Fase 1 · Eventos de domínio
-- Publica eventos na fila a partir das mudanças que as RPCs já fazem, sem alterar
-- a assinatura nem o corpo de nenhuma RPC. O payload leva só identificadores e
-- estados (nada de texto livre), para o evento não vazar conteúdo restrito.

create or replace function public.events_on_project()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    perform public.emit_event('project.created', new.id,
      jsonb_build_object('ownerId', new.owner_id, 'category', new.category, 'visibility', new.visibility));
  elsif old.published_at is null and new.published_at is not null then
    perform public.emit_event('project.published', new.id,
      jsonb_build_object('ownerId', new.owner_id, 'category', new.category, 'publishedAt', new.published_at));
  end if;
  return new;
end $$;
drop trigger if exists projects_emit_events on public.projects;
create trigger projects_emit_events after insert or update of published_at on public.projects
  for each row execute function public.events_on_project();

-- Avaliação e feedback ficam registrados no histórico pelas RPCs evaluate_project
-- e send_project_feedback; o evento nasce desse registro.
create or replace function public.events_on_project_history()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind = 'decision' then
    perform public.emit_event('project.evaluated', new.project_id, jsonb_build_object(
      'historyId', new.id, 'mentorId', new.author_id, 'fromStage', new.from_stage, 'toStage', new.to_stage));
  elsif new.kind = 'feedback' then
    perform public.emit_event('feedback.sent', new.project_id,
      jsonb_build_object('historyId', new.id, 'mentorId', new.author_id));
  end if;
  return new;
end $$;
drop trigger if exists project_history_emit_events on public.project_history;
create trigger project_history_emit_events after insert on public.project_history
  for each row execute function public.events_on_project_history();

create or replace function public.events_on_mentorship()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_payload jsonb := jsonb_build_object('mentorshipId', new.id, 'mentorId', new.mentor_id, 'initiator', new.initiator);
begin
  if tg_op = 'INSERT' and new.status = 'requested' then
    perform public.emit_event('mentorship.requested', new.project_id, v_payload);
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'accepted' then
      perform public.emit_event('mentorship.accepted', new.project_id, v_payload);
    elsif new.status = 'ended' then
      perform public.emit_event('mentorship.ended', new.project_id, v_payload || jsonb_build_object('endedBy', new.ended_by));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists mentorships_emit_events on public.mentorships;
create trigger mentorships_emit_events after insert or update of status on public.mentorships
  for each row execute function public.events_on_mentorship();

create or replace function public.events_on_meeting()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.emit_event('meeting.scheduled', new.project_id,
    jsonb_build_object('meetingId', new.id, 'organizerId', new.organizer_id, 'startsAt', new.starts_at));
  return new;
end $$;
drop trigger if exists project_meetings_emit_events on public.project_meetings;
create trigger project_meetings_emit_events after insert on public.project_meetings
  for each row execute function public.events_on_meeting();

create or replace function public.events_on_comment()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.emit_event('comment.created', new.project_id,
    jsonb_build_object('commentId', new.id, 'authorId', new.user_id));
  return new;
end $$;
drop trigger if exists project_comments_emit_events on public.project_comments;
create trigger project_comments_emit_events after insert on public.project_comments
  for each row execute function public.events_on_comment();

create or replace function public.events_on_message()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.emit_event('message.sent', new.project_id, jsonb_build_object(
    'messageId', new.id, 'conversationId', new.conversation_id, 'senderId', new.sender_id, 'kind', new.kind));
  return new;
end $$;
drop trigger if exists messages_emit_events on public.messages;
create trigger messages_emit_events after insert on public.messages
  for each row execute function public.events_on_message();

revoke all on function public.events_on_project(), public.events_on_project_history(), public.events_on_mentorship(),
  public.events_on_meeting(), public.events_on_comment(), public.events_on_message() from public, anon, authenticated;
