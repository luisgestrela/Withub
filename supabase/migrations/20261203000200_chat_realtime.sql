-- Fase 2 · Chat em tempo real
-- 1) messages entra na publicação do Realtime (Postgres Changes). A RLS de messages
--    (messages_read_member) já limita quem recebe cada mensagem.
-- 2) Canais privados "chat:<conversation_id>" para "digitando" e presença: só membros entram.
-- 3) unread_count() devolve só o número de mensagens não lidas.
-- 4) list_messages() pagina as mensagens por cursor, das mais novas para as mais antigas.

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- Confere se o tópico é "chat:<uuid>" de uma conversa da qual quem pede participa.
create or replace function public.can_join_chat_topic(p_topic text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_topic is null or p_topic !~ '^chat:[0-9a-f-]{36}$' then return false; end if;
  return public.is_mentor() and public.is_conversation_member(substring(p_topic from 6)::uuid);
end $$;
revoke all on function public.can_join_chat_topic(text) from public, anon;
grant execute on function public.can_join_chat_topic(text) to authenticated;

drop policy if exists withub_chat_channel_read on realtime.messages;
create policy withub_chat_channel_read on realtime.messages for select to authenticated
  using (public.can_join_chat_topic(realtime.topic()));
drop policy if exists withub_chat_channel_write on realtime.messages;
create policy withub_chat_channel_write on realtime.messages for insert to authenticated
  with check (public.can_join_chat_topic(realtime.topic()));

-- Total de mensagens não lidas de quem chama (substitui somar todas as conversas no navegador).
create or replace function public.unread_count()
returns bigint language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)
  from public.messages msg
  join public.conversation_members mine on mine.conversation_id = msg.conversation_id and mine.user_id = auth.uid()
  where msg.sender_id is distinct from auth.uid() and msg.created_at > mine.last_read_at;
$$;
revoke all on function public.unread_count() from public, anon;
grant execute on function public.unread_count() to authenticated;

-- Página de mensagens: as p_limit anteriores ao cursor '<created_at>|<id>' (padrão 50, máximo 100).
-- Roda com os direitos de quem chama, então a RLS de messages vale.
create or replace function public.list_messages(p_conversation_id uuid, p_before text default null, p_limit int default 50)
returns setof public.messages language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_at timestamptz;
  v_id uuid;
begin
  if p_before is not null and p_before ~ '^[^|]+\|[0-9a-f-]{36}$' then
    v_at := split_part(p_before, '|', 1)::timestamptz;
    v_id := split_part(p_before, '|', 2)::uuid;
  end if;
  return query
    select m.* from public.messages m
    where m.conversation_id = p_conversation_id
      and (v_at is null or m.created_at < v_at or (m.created_at = v_at and m.id < v_id))
    order by m.created_at desc, m.id desc
    limit v_limit + 1;
end $$;
revoke all on function public.list_messages(uuid, text, int) from public, anon;
grant execute on function public.list_messages(uuid, text, int) to authenticated;
