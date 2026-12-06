-- Fase 3B · Moderação
-- Comentários, mensagens de texto em grupos e projetos públicos passam por um classificador
-- (worker, módulo moderation) antes de ficarem visíveis para os outros. Regras:
--   * conteúdo novo nasce "pending"; o autor sempre vê o que escreveu;
--   * o classificador aprova ("approved") ou oculta ("hidden") e manda para a fila;
--   * em dúvida ou erro do classificador, fica oculto até revisão humana;
--   * nada é apagado automaticamente.
-- Conteúdo que já existia antes desta migration fica "approved" (sem classificação retroativa).

do $$ begin
  create type public.moderation_status as enum ('pending', 'approved', 'hidden');
exception when duplicate_object then null; end $$;

-- A coluna nasce com padrão "approved" (preenche o legado) e depois o padrão muda.
alter table public.project_comments add column if not exists moderation_status public.moderation_status not null default 'approved';
alter table public.project_comments alter column moderation_status set default 'pending';
alter table public.messages add column if not exists moderation_status public.moderation_status not null default 'approved';
alter table public.projects add column if not exists moderation_status public.moderation_status not null default 'approved';
-- O navegador não tem grant de escrita nessas colunas: comentários são forçados a "pending"
-- pela trigger abaixo; mensagens e projetos só mudam por RPC ou pela chave de serviço.

create index if not exists project_comments_moderation_idx on public.project_comments(moderation_status) where moderation_status <> 'approved';
create index if not exists messages_moderation_idx on public.messages(moderation_status) where moderation_status <> 'approved';
create index if not exists projects_moderation_idx on public.projects(moderation_status) where moderation_status <> 'approved';

-- ── Status inicial ───────────────────────────────────────────────────
create or replace function public.moderation_on_comment_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.moderation_status := 'pending'; -- ignora qualquer valor enviado pelo cliente
  return new;
end $$;
drop trigger if exists project_comments_moderation_default on public.project_comments;
create trigger project_comments_moderation_default before insert on public.project_comments
  for each row execute function public.moderation_on_comment_insert();

-- Só mensagens de texto em grupos são classificadas; conversas diretas e figurinhas ficam visíveis.
create or replace function public.moderation_on_message_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.moderation_status := case
    when new.kind = 'text' and exists (select 1 from public.conversations c where c.id = new.conversation_id and c.type = 'group')
      then 'pending'::public.moderation_status
    else 'approved'::public.moderation_status
  end;
  return new;
end $$;
drop trigger if exists messages_moderation_default on public.messages;
create trigger messages_moderation_default before insert on public.messages
  for each row execute function public.moderation_on_message_insert();

-- Projeto público: ao ser publicado ou ter título/descrição editados, volta a "pending".
create or replace function public.moderation_on_project_write()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.visibility = 'public' and (
    tg_op = 'INSERT'
    or old.visibility is distinct from 'public'
    or new.title is distinct from old.title
    or new.description is distinct from old.description
  ) then
    new.moderation_status := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists projects_moderation_status on public.projects;
create trigger projects_moderation_status before insert or update of visibility, title, description on public.projects
  for each row execute function public.moderation_on_project_write();

-- ── Fila de moderação ────────────────────────────────────────────────
create table if not exists public.moderation_queue (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('comment', 'message', 'project')),
  entity_id text not null check (length(entity_id) between 1 and 64),
  category text not null check (category in ('ok', 'ofensivo', 'assedio', 'spam', 'dados_pessoais', 'outro')),
  reason text not null default '' check (length(reason) <= 500),
  reported_by uuid references public.profiles(id) on delete set null, -- nulo = classificador
  status text not null default 'open' check (status in ('open', 'approved', 'hidden')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'open') = (reviewed_at is null))
);
create index if not exists moderation_queue_status_idx on public.moderation_queue(status, created_at desc, id desc);
create index if not exists moderation_queue_entity_idx on public.moderation_queue(entity_type, entity_id);
-- Idempotência: um item aberto do classificador por conteúdo; uma denúncia aberta por usuário e conteúdo.
create unique index if not exists moderation_queue_one_open_auto
  on public.moderation_queue(entity_type, entity_id) where status = 'open' and reported_by is null;
create unique index if not exists moderation_queue_one_open_report
  on public.moderation_queue(entity_type, entity_id, reported_by) where status = 'open' and reported_by is not null;

alter table public.moderation_queue enable row level security;
revoke all on table public.moderation_queue from anon, authenticated;
grant select on table public.moderation_queue to authenticated; -- política: só admin
grant select, insert, update on table public.moderation_queue to service_role;
drop policy if exists moderation_queue_admin_read on public.moderation_queue;
create policy moderation_queue_admin_read on public.moderation_queue for select to authenticated using (public.is_admin());

-- ── Visibilidade ─────────────────────────────────────────────────────
-- Projeto público só aparece para todos quando aprovado; dono, membros da instituição
-- (projetos internos) e mentores vinculados continuam vendo pelos outros critérios.
create or replace function public.can_view_project(p_project_id text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists (
    select 1 from public.projects p
    left join public.profiles me on me.id=auth.uid()
    where p.id=p_project_id and p.deleted_at is null and (
      (p.visibility='public' and (p.moderation_status='approved' or public.is_admin()))
      or p.owner_id=auth.uid()
      or (p.visibility='internal' and me.role in ('student','mentor')
          and nullif(btrim(p.institution),'') is not null
          and p.institution=me.institution)
      or exists (
        select 1 from public.mentorships m
        where m.project_id=p.id and m.mentor_id=auth.uid()
          and (m.status in ('accepted','active') or (m.status='requested' and m.initiator='student'))
      )
    )
  )
$$;

drop policy if exists project_comments_read_visible on public.project_comments;
create policy project_comments_read_visible on public.project_comments for select to anon,authenticated
  using (public.can_view_project(project_id) and (moderation_status='approved' or user_id=auth.uid() or public.is_admin()));

drop policy if exists messages_read_member on public.messages;
create policy messages_read_member on public.messages for select to authenticated
  using (public.is_mentor() and public.is_conversation_member(conversation_id)
         and (moderation_status='approved' or sender_id=auth.uid()));

-- Views (rodam como dono, por isso o filtro é explícito). Colunas novas vão no fim.
create or replace view public.project_feed as
select p.id,p.owner_id,owner.full_name as author_name,p.title,p.description,p.category,
       p.cover_gradient,p.visibility,p.institution,p.stage,p.seeking_mentor,p.publish_requested,
       p.created_at,p.updated_at,p.published_at,
       coalesce((select array_agg(t.label order by t.sort_order,t.created_at) from public.project_tags t where t.project_id=p.id and t.tag_type='skill'),'{}'::text[]) as skills,
       coalesce((select array_agg(t.label order by t.sort_order,t.created_at) from public.project_tags t where t.project_id=p.id and t.tag_type='knowledge'),'{}'::text[]) as knowledge,
       coalesce((select array_agg(t.label order by t.sort_order,t.created_at) from public.project_tags t where t.project_id=p.id and t.tag_type='technology'),'{}'::text[]) as technologies,
       coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'storage_path',i.storage_path,'original_name',i.original_name,'mime_type',i.mime_type,'sort_order',i.sort_order) order by i.sort_order)
                 from public.project_images i where i.project_id=p.id),'[]'::jsonb) as images,
       coalesce((select count(*) from public.project_likes l where l.project_id=p.id),0)::bigint as like_count,
       coalesce((select count(*) from public.project_comments c where c.project_id=p.id and c.moderation_status='approved'),0)::bigint as comment_count,
       coalesce((select count(*) from public.project_reposts r where r.project_id=p.id),0)::bigint as repost_count,
       lic.code as license_code,lic.license_type,lic.holder_name as license_holder,lic.issued_at as license_issued_at,lic.status as license_status,
       p.moderation_status
from public.projects p
join public.profiles owner on owner.id=p.owner_id
left join public.project_licenses lic on lic.project_id=p.id
where p.deleted_at is null and public.can_view_project(p.id);

create or replace view public.project_comment_feed as
select c.id,c.project_id,c.user_id,p.full_name as author_name,c.body,c.created_at,c.moderation_status
from public.project_comments c join public.profiles p on p.id=c.user_id
where public.can_view_project(c.project_id)
  and (c.moderation_status='approved' or c.user_id=auth.uid());

create or replace view public.conversation_inbox as
select c.id,c.type,c.name,
       coalesce((select array_agg(cm.user_id order by cm.joined_at) from public.conversation_members cm where cm.conversation_id=c.id),'{}'::uuid[]) as member_ids,
       (select count(*) from public.messages msg join public.conversation_members mine on mine.conversation_id=msg.conversation_id and mine.user_id=auth.uid()
        where msg.conversation_id=c.id and msg.sender_id is distinct from auth.uid() and msg.created_at>mine.last_read_at and msg.moderation_status='approved') as unread_count,
       (select msg.created_at from public.messages msg where msg.conversation_id=c.id and (msg.moderation_status='approved' or msg.sender_id=auth.uid()) order by msg.created_at desc,msg.id desc limit 1) as last_message_at,
       (select msg.kind from public.messages msg where msg.conversation_id=c.id and (msg.moderation_status='approved' or msg.sender_id=auth.uid()) order by msg.created_at desc,msg.id desc limit 1) as last_message_kind,
       (select msg.body from public.messages msg where msg.conversation_id=c.id and (msg.moderation_status='approved' or msg.sender_id=auth.uid()) order by msg.created_at desc,msg.id desc limit 1) as last_message_body,
       (select msg.project_id from public.messages msg where msg.conversation_id=c.id and (msg.moderation_status='approved' or msg.sender_id=auth.uid()) order by msg.created_at desc,msg.id desc limit 1) as last_message_project_id
from public.conversations c
where public.is_conversation_member(c.id);

create or replace function public.unread_count()
returns bigint language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)
  from public.messages msg
  join public.conversation_members mine on mine.conversation_id = msg.conversation_id and mine.user_id = auth.uid()
  where msg.sender_id is distinct from auth.uid() and msg.created_at > mine.last_read_at and msg.moderation_status = 'approved';
$$;

-- ── RPCs ─────────────────────────────────────────────────────────────
-- Denúncia feita por um usuário (comentário ou projeto que ele consegue ver).
-- Não oculta nada sozinha: o item entra na fila para um administrador decidir.
create or replace function public.report_content(p_entity_type text, p_entity_id text, p_category text, p_reason text default '')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Faça login para denunciar.' using errcode = '42501'; end if;
  if p_category not in ('ofensivo', 'assedio', 'spam', 'dados_pessoais', 'outro') then
    raise exception 'Motivo de denúncia inválido.' using errcode = '22023';
  end if;
  if length(coalesce(p_reason, '')) > 500 then raise exception 'Descrição longa demais.' using errcode = '22023'; end if;
  if p_entity_type = 'comment' then
    if p_entity_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or not exists (
      select 1 from public.project_comments c where c.id = p_entity_id::uuid and public.can_view_project(c.project_id)
    ) then raise exception 'Comentário não encontrado.' using errcode = 'P0002'; end if;
  elsif p_entity_type = 'project' then
    if not public.can_view_project(p_entity_id) then raise exception 'Projeto não encontrado.' using errcode = 'P0002'; end if;
  else
    raise exception 'Tipo de conteúdo inválido.' using errcode = '22023';
  end if;
  if (select count(*) from public.moderation_queue q where q.reported_by = auth.uid() and q.created_at > now() - interval '1 day') >= 20 then
    raise exception 'Limite diário de denúncias atingido.' using errcode = '54000';
  end if;

  insert into public.moderation_queue (entity_type, entity_id, category, reason, reported_by)
  values (p_entity_type, p_entity_id, p_category, btrim(coalesce(p_reason, '')), auth.uid())
  on conflict (entity_type, entity_id, reported_by) where status = 'open' and reported_by is not null do nothing
  returning id into v_id;
  if v_id is null then -- já denunciado por este usuário e ainda aberto: mesma resposta
    select q.id into v_id from public.moderation_queue q
    where q.entity_type = p_entity_type and q.entity_id = p_entity_id and q.reported_by = auth.uid() and q.status = 'open';
  end if;
  return v_id;
end $$;

-- Aplica um status ao conteúdo (uso interno das RPCs abaixo).
create or replace function public.set_moderation_status(p_entity_type text, p_entity_id text, p_status public.moderation_status, p_only_pending boolean)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_found boolean;
begin
  if p_entity_type = 'comment' then
    update public.project_comments set moderation_status = p_status
    where id::text = p_entity_id and (not p_only_pending or moderation_status = 'pending');
  elsif p_entity_type = 'message' then
    update public.messages set moderation_status = p_status
    where id::text = p_entity_id and (not p_only_pending or moderation_status = 'pending');
  elsif p_entity_type = 'project' then
    update public.projects set moderation_status = p_status
    where id = p_entity_id and (not p_only_pending or moderation_status = 'pending');
  else
    raise exception 'Tipo de conteúdo inválido.' using errcode = '22023';
  end if;
  v_found := found;
  return v_found;
end $$;

-- Decisão de um administrador: aprovar (fica visível) ou manter oculto.
-- Fecha todos os itens abertos do mesmo conteúdo.
create or replace function public.review_moderation_item(p_item_id uuid, p_decision text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_item public.moderation_queue%rowtype; v_status text;
begin
  if not public.is_admin() then raise exception 'Área restrita a administradores.' using errcode = '42501'; end if;
  if p_decision not in ('approve', 'hide') then raise exception 'Decisão inválida.' using errcode = '22023'; end if;
  select * into v_item from public.moderation_queue where id = p_item_id for update;
  if not found then raise exception 'Item não encontrado.' using errcode = 'P0002'; end if;
  v_status := case when p_decision = 'approve' then 'approved' else 'hidden' end;
  perform public.set_moderation_status(v_item.entity_type, v_item.entity_id, v_status::public.moderation_status, false);
  update public.moderation_queue
  set status = v_status, reviewed_by = auth.uid(), reviewed_at = now()
  where entity_type = v_item.entity_type and entity_id = v_item.entity_id and (status = 'open' or id = p_item_id);
end $$;

-- Resultado do classificador (worker, chave de serviço). Idempotente:
-- só mexe em conteúdo ainda "pending" e a fila aceita um item aberto do classificador por conteúdo.
-- p_content_md5: md5 do texto classificado. Se o projeto foi editado enquanto a IA respondia,
-- o resultado é descartado ("stale") e o conteúdo segue pendente até o evento da nova edição.
create or replace function public.apply_moderation_result(
  p_entity_type text, p_entity_id text, p_allowed boolean, p_category text, p_reason text, p_content_md5 text default null
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_changed boolean;
begin
  if p_content_md5 is not null and p_entity_type = 'project' and not exists (
    select 1 from public.projects p where p.id = p_entity_id and md5(p.title || E'\n' || p.description) = p_content_md5
  ) then
    return 'stale';
  end if;
  v_changed := public.set_moderation_status(p_entity_type, p_entity_id,
    case when p_allowed then 'approved' else 'hidden' end::public.moderation_status, true);
  if not v_changed then return 'skipped'; end if;
  if not p_allowed then
    insert into public.moderation_queue (entity_type, entity_id, category, reason)
    values (p_entity_type, p_entity_id, coalesce(p_category, 'outro'), left(coalesce(p_reason, ''), 500))
    on conflict (entity_type, entity_id) where status = 'open' and reported_by is null do nothing;
    return 'hidden';
  end if;
  return 'approved';
end $$;

-- Página da fila para o administrador, com o conteúdo para decidir (padrão 20, máximo 100).
create or replace function public.list_moderation_queue(
  p_status text default 'open', p_before_at timestamptz default null, p_before_id uuid default null, p_limit int default 20
) returns table (
  id uuid, entity_type text, entity_id text, category text, reason text, status text,
  reported_by uuid, reporter_name text, reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz,
  content_status text, content_title text, content_body text, author_id uuid, author_name text, project_id text
) language sql stable security definer set search_path = public, pg_temp as $$
  select q.id, q.entity_type, q.entity_id, q.category, q.reason, q.status,
         q.reported_by, rep.full_name, q.reviewed_by, q.reviewed_at, q.created_at,
         coalesce(c.moderation_status, m.moderation_status, p.moderation_status)::text,
         coalesce(cp.title, p.title, conv.name),
         coalesce(c.body, m.body, p.description),
         coalesce(c.user_id, m.sender_id, p.owner_id),
         author.full_name,
         coalesce(c.project_id, p.id)
  from public.moderation_queue q
  left join public.profiles rep on rep.id = q.reported_by
  left join public.project_comments c on q.entity_type = 'comment' and c.id::text = q.entity_id
  left join public.projects cp on cp.id = c.project_id
  left join public.messages m on q.entity_type = 'message' and m.id::text = q.entity_id
  left join public.conversations conv on conv.id = m.conversation_id
  left join public.projects p on q.entity_type = 'project' and p.id = q.entity_id
  left join public.profiles author on author.id = coalesce(c.user_id, m.sender_id, p.owner_id)
  where public.is_admin()
    and (p_status = 'all' or q.status = p_status)
    and (p_before_at is null or q.created_at < p_before_at or (q.created_at = p_before_at and q.id < p_before_id))
  order by q.created_at desc, q.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100) + 1;
$$;

revoke all on function public.moderation_on_comment_insert(), public.moderation_on_message_insert(),
  public.moderation_on_project_write() from public, anon, authenticated;
revoke all on function public.set_moderation_status(text, text, public.moderation_status, boolean) from public, anon, authenticated;
revoke all on function public.apply_moderation_result(text, text, boolean, text, text, text) from public, anon, authenticated;
revoke all on function public.report_content(text, text, text, text) from public, anon;
revoke all on function public.review_moderation_item(uuid, text) from public, anon;
revoke all on function public.list_moderation_queue(text, timestamptz, uuid, int) from public, anon;
grant execute on function public.report_content(text, text, text, text), public.review_moderation_item(uuid, text),
  public.list_moderation_queue(text, timestamptz, uuid, int) to authenticated;
grant execute on function public.apply_moderation_result(text, text, boolean, text, text, text) to service_role;
