-- Fase 1 · Fila de eventos (Supabase Queues / pgmq)
-- Cria as filas withub_events e withub_events_dlq e as funções que o servidor usa.
-- As funções de leitura e controle da fila só podem ser executadas pela service_role (backend).

create extension if not exists pgmq;

do $$ begin
  if not exists (select 1 from pgmq.list_queues() where queue_name = 'withub_events') then
    perform pgmq.create('withub_events');
  end if;
  if not exists (select 1 from pgmq.list_queues() where queue_name = 'withub_events_dlq') then
    perform pgmq.create('withub_events_dlq');
  end if;
end $$;

-- Publica um evento no formato { id, type, version, occurredAt, actorId, projectId?, payload }.
-- Chamada pelas triggers de evento; roda na mesma transação da mudança (se a mudança
-- for desfeita, o evento também é).
create or replace function public.emit_event(
  p_type text, p_project_id text default null, p_payload jsonb default '{}'::jsonb, p_version int default 1
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := gen_random_uuid();
begin
  perform pgmq.send('withub_events', jsonb_build_object(
    'id', v_id,
    'type', p_type,
    'version', p_version,
    'occurredAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'actorId', auth.uid(),
    'projectId', p_project_id,
    'payload', coalesce(p_payload, '{}'::jsonb)
  ));
  return v_id;
end $$;

-- Lê um lote; as mensagens lidas ficam invisíveis por p_visibility_seconds.
create or replace function public.queue_read(p_qty int default 10, p_visibility_seconds int default 30)
returns table (msg_id bigint, read_ct int, enqueued_at timestamptz, message jsonb)
language sql security definer set search_path = public, pg_temp as $$
  select r.msg_id, r.read_ct, r.enqueued_at, r.message
  from pgmq.read('withub_events', greatest(p_visibility_seconds, 1), least(greatest(p_qty, 1), 100)) r;
$$;

-- Evento tratado com sucesso: sai da fila e vai para o arquivo.
create or replace function public.queue_archive(p_msg_id bigint)
returns boolean language sql security definer set search_path = public, pg_temp as $$
  select pgmq.archive('withub_events', p_msg_id);
$$;

-- Falhou: reaparece na fila depois de p_delay_seconds (backoff).
create or replace function public.queue_retry(p_msg_id bigint, p_delay_seconds int)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pgmq.set_vt('withub_events', p_msg_id, greatest(p_delay_seconds, 1));
end $$;

-- Falhou demais: copia para a DLQ com o motivo e arquiva na fila principal.
create or replace function public.queue_dead_letter(p_msg_id bigint, p_message jsonb, p_error text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pgmq.send('withub_events_dlq', p_message || jsonb_build_object('lastError', left(coalesce(p_error, ''), 2000)));
  perform pgmq.archive('withub_events', p_msg_id);
end $$;

-- Usado pelo GET /health: confirma que a fila responde e informa o tamanho.
create or replace function public.queue_health()
returns table (queue_name text, queue_length bigint)
language sql security definer set search_path = public, pg_temp as $$
  select m.queue_name, m.queue_length from pgmq.metrics_all() m
  where m.queue_name in ('withub_events', 'withub_events_dlq');
$$;

revoke all on function public.emit_event(text, text, jsonb, int) from public, anon, authenticated;
revoke all on function public.queue_read(int, int) from public, anon, authenticated;
revoke all on function public.queue_archive(bigint) from public, anon, authenticated;
revoke all on function public.queue_retry(bigint, int) from public, anon, authenticated;
revoke all on function public.queue_dead_letter(bigint, jsonb, text) from public, anon, authenticated;
revoke all on function public.queue_health() from public, anon, authenticated;
grant execute on function public.queue_read(int, int), public.queue_archive(bigint), public.queue_retry(bigint, int),
  public.queue_dead_letter(bigint, jsonb, text), public.queue_health() to service_role;
