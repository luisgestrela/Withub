-- Fase 2 · Busca (etapa A: Postgres)
-- Busca de projetos por texto completo (português, sem acento) combinada com
-- similaridade trigram, para tolerar erro de digitação. Busca de mentores por nome,
-- cargo, especialidades e áreas STEAM.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- unaccent não é IMMUTABLE; este invólucro permite usá-lo em índices e colunas mantidas por trigger.
create or replace function public.immutable_unaccent(p_text text)
returns text language sql immutable parallel safe strict set search_path = extensions, public, pg_temp as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, p_text);
$$;

-- O título e a descrição estão em projects, mas as tags estão em project_tags.
-- Uma coluna GENERATED não pode ler outra tabela, então as colunas são mantidas por trigger.
alter table public.projects add column if not exists search_document tsvector;
alter table public.projects add column if not exists search_text text;

create or replace function public.project_tags_text(p_project_id text)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(string_agg(t.label, ' ' order by t.sort_order, t.created_at), '')
  from public.project_tags t where t.project_id = p_project_id;
$$;

create or replace function public.build_search_document(p_title text, p_tags text, p_description text)
returns tsvector language sql immutable parallel safe set search_path = public, pg_temp as $$
  select setweight(to_tsvector('portuguese', public.immutable_unaccent(coalesce(p_title, ''))), 'A')
      || setweight(to_tsvector('portuguese', public.immutable_unaccent(coalesce(p_tags, ''))), 'B')
      || setweight(to_tsvector('portuguese', public.immutable_unaccent(coalesce(p_description, ''))), 'C');
$$;

create or replace function public.build_search_text(p_title text, p_tags text)
returns text language sql immutable parallel safe set search_path = public, pg_temp as $$
  select lower(public.immutable_unaccent(coalesce(p_title, '') || ' ' || coalesce(p_tags, '')));
$$;

create or replace function public.projects_refresh_search()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_tags text := case when tg_op = 'INSERT' then '' else public.project_tags_text(new.id) end;
begin
  new.search_document := public.build_search_document(new.title, v_tags, new.description);
  new.search_text := public.build_search_text(new.title, v_tags);
  return new;
end $$;
drop trigger if exists projects_refresh_search on public.projects;
create trigger projects_refresh_search before insert or update of title, description on public.projects
  for each row execute function public.projects_refresh_search();

create or replace function public.project_tags_refresh_search()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_project text := coalesce(new.project_id, old.project_id); v_tags text;
begin
  v_tags := public.project_tags_text(v_project);
  update public.projects
     set search_document = public.build_search_document(title, v_tags, description),
         search_text = public.build_search_text(title, v_tags)
   where id = v_project;
  return null;
end $$;
drop trigger if exists project_tags_refresh_search on public.project_tags;
create trigger project_tags_refresh_search after insert or update or delete on public.project_tags
  for each row execute function public.project_tags_refresh_search();

-- Preenche os projetos que já existem sem mexer em updated_at.
alter table public.projects disable trigger projects_touch_updated_at;
update public.projects p
   set search_document = public.build_search_document(p.title, public.project_tags_text(p.id), p.description),
       search_text = public.build_search_text(p.title, public.project_tags_text(p.id));
alter table public.projects enable trigger projects_touch_updated_at;

create index if not exists projects_search_document_idx on public.projects using gin (search_document);
create index if not exists projects_search_text_trgm_idx on public.projects using gin (search_text extensions.gin_trgm_ops);

-- Busca de projetos. Respeita can_view_project (roda com o auth.uid() de quem chama).
-- Cursor: '<pontuação>|<id>' do último item da página anterior (o servidor o torna opaco).
create or replace function public.search_projects(
  p_query text, p_category public.steam_category default null, p_cursor text default null, p_limit int default 20
) returns table (id text, score numeric)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v_q text := lower(public.immutable_unaccent(btrim(coalesce(p_query, ''))));
  v_tsq tsquery;
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_cursor_score numeric;
  v_cursor_id text;
begin
  if length(v_q) < 2 then return; end if;
  v_tsq := websearch_to_tsquery('portuguese', v_q);
  if p_cursor is not null and p_cursor ~ '^[0-9.]+\|[A-Za-z0-9_-]{1,64}$' then
    v_cursor_score := split_part(p_cursor, '|', 1)::numeric;
    v_cursor_id := split_part(p_cursor, '|', 2);
  end if;
  return query
    select r.id, r.score from (
      select p.id,
             round((ts_rank(p.search_document, v_tsq) + word_similarity(v_q, coalesce(p.search_text, '')))::numeric, 6) as score
      from public.projects p
      where p.deleted_at is null
        and (p_category is null or p.category = p_category)
        and (p.search_document @@ v_tsq or word_similarity(v_q, coalesce(p.search_text, '')) >= 0.35)
        and public.can_view_project(p.id)
    ) r
    where v_cursor_score is null or r.score < v_cursor_score or (r.score = v_cursor_score and r.id < v_cursor_id)
    order by r.score desc, r.id desc
    limit v_limit + 1;
end $$;

-- Busca de mentores por nome, cargo, especialidades e áreas STEAM (em inglês e português).
create or replace function public.mentor_search_text(p_name text, p_position text, p_specialties text[], p_areas public.steam_category[])
returns text language sql immutable parallel safe set search_path = public, pg_temp as $$
  select lower(public.immutable_unaccent(concat_ws(' ', p_name, p_position, array_to_string(p_specialties, ' '),
    array_to_string(p_areas::text[], ' '),
    (select string_agg(case a::text when 'science' then 'ciencias' when 'technology' then 'tecnologia'
       when 'engineering' then 'engenharia' when 'arts' then 'artes' when 'mathematics' then 'matematica' end, ' ')
     from unnest(p_areas) a))));
$$;

create or replace function public.search_mentors(p_query text, p_cursor text default null, p_limit int default 20)
returns table (id uuid, score numeric)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v_q text := lower(public.immutable_unaccent(btrim(coalesce(p_query, ''))));
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_cursor_score numeric;
  v_cursor_id uuid;
begin
  if length(v_q) < 2 then return; end if;
  if p_cursor is not null and p_cursor ~ '^[0-9.]+\|[0-9a-f-]{36}$' then
    v_cursor_score := split_part(p_cursor, '|', 1)::numeric;
    v_cursor_id := split_part(p_cursor, '|', 2)::uuid;
  end if;
  return query
    select r.id, r.score from (
      select p.id,
             round((word_similarity(v_q, t.doc) + case when t.doc like '%' || v_q || '%' then 1 else 0 end)::numeric, 6) as score
      from public.profiles p
      join public.mentor_profiles mp on mp.user_id = p.id
      cross join lateral (select public.mentor_search_text(p.full_name, mp.position, mp.specialties, mp.steam_areas) as doc) t
      where p.role = 'mentor'
        and (t.doc like '%' || v_q || '%' or word_similarity(v_q, t.doc) >= 0.35)
    ) r
    where v_cursor_score is null or r.score < v_cursor_score or (r.score = v_cursor_score and r.id < v_cursor_id)
    order by r.score desc, r.id desc
    limit v_limit + 1;
end $$;

revoke all on function public.search_projects(text, public.steam_category, text, int) from public, anon;
revoke all on function public.search_mentors(text, text, int) from public, anon;
revoke all on function public.project_tags_text(text) from public, anon, authenticated;
grant execute on function public.search_projects(text, public.steam_category, text, int), public.search_mentors(text, text, int) to authenticated;
