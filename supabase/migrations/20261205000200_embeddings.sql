-- Fase 3B · Matching de mentores (pgvector)
-- Embeddings de projetos e mentores gerados pelo worker (módulo matching) com a Voyage AI.
-- A dimensão acompanha o modelo (AI_EMBEDDING_MODEL): voyage-3.5 = 1024. Trocar para um
-- modelo de outra dimensão exige uma migration nova alterando a coluna e um novo backfill.

create extension if not exists vector with schema extensions;

create table if not exists public.embeddings (
  entity_type text not null check (entity_type in ('project', 'mentor')),
  entity_id text not null check (length(entity_id) between 1 and 64),
  model text not null check (length(model) between 1 and 100),
  vector extensions.vector(1024) not null,
  -- Hash do texto que gerou o vetor: evita chamar a IA de novo quando nada mudou.
  content_hash text not null,
  updated_at timestamptz not null default now(),
  constraint embeddings_entity_model_key unique (entity_type, entity_id, model)
);
create index if not exists embeddings_vector_cosine_idx
  on public.embeddings using hnsw (vector extensions.vector_cosine_ops);

-- Só o backend (chave de serviço) lê e grava vetores.
alter table public.embeddings enable row level security;
revoke all on table public.embeddings from anon, authenticated;
grant select, insert, update, delete on table public.embeddings to service_role;

-- Top N mentores para um projeto, por similaridade de cosseno.
-- Regras: só perfis de mentor; fora o dono; fora quem já tem vínculo aberto com o projeto;
-- fora quem já está no limite de mentorias em andamento (aceitas ou ativas);
-- mentores da mesma área STEAM do projeto ganham um bônus de 0,1 na pontuação.
-- Executável só pela chave de serviço: a rota da API checa a permissão antes.
create or replace function public.match_mentors(
  p_project_id text, p_model text, p_limit int default 5, p_max_active int default 5
) returns table (
  mentor_id uuid, full_name text, mentor_position text, institution text, avatar_path text,
  specialties text[], steam_areas text[], similarity double precision, same_area boolean,
  active_count int, score double precision
) language sql stable security definer set search_path = public, extensions, pg_temp as $$
  with project as (
    select p.id, p.owner_id, p.category, e.vector
    from public.projects p
    join public.embeddings e on e.entity_type = 'project' and e.entity_id = p.id and e.model = p_model
    where p.id = p_project_id and p.deleted_at is null
  ), workload as (
    select m.mentor_id, count(*)::int as active_count
    from public.mentorships m where m.status in ('accepted', 'active')
    group by m.mentor_id
  ), candidates as (
    select pr.id as mentor_id, pr.full_name, mp.position as mentor_position, pr.institution, pr.avatar_path,
           mp.specialties, mp.steam_areas::text[] as steam_areas,
           1 - (e.vector <=> project.vector) as similarity,
           project.category = any (mp.steam_areas) as same_area,
           coalesce(w.active_count, 0) as active_count
    from project
    join public.embeddings e on e.entity_type = 'mentor' and e.model = p_model
    join public.profiles pr on pr.id::text = e.entity_id and pr.role = 'mentor'
    join public.mentor_profiles mp on mp.user_id = pr.id
    left join workload w on w.mentor_id = pr.id
    where pr.id <> project.owner_id
      and coalesce(w.active_count, 0) < greatest(p_max_active, 1)
      and not exists (
        select 1 from public.mentorships m
        where m.project_id = project.id and m.mentor_id = pr.id and m.status in ('requested', 'accepted', 'active')
      )
  )
  select c.*, c.similarity + case when c.same_area then 0.1 else 0 end as score
  from candidates c
  order by score desc, c.similarity desc, c.mentor_id
  limit least(greatest(coalesce(p_limit, 5), 1), 20);
$$;
revoke all on function public.match_mentors(text, text, int, int) from public, anon, authenticated;
grant execute on function public.match_mentors(text, text, int, int) to service_role;

-- Eventos novos: project.updated (título, descrição, categoria ou tags) e mentor.updated.
-- O payload leva só identificadores e nomes de campos, nunca o texto.
create or replace function public.events_on_project_update()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_fields text[] := '{}';
begin
  if new.title is distinct from old.title then v_fields := v_fields || 'title'; end if;
  if new.description is distinct from old.description then v_fields := v_fields || 'description'; end if;
  if new.category is distinct from old.category then v_fields := v_fields || 'category'; end if;
  if cardinality(v_fields) > 0 then
    perform public.emit_event('project.updated', new.id, jsonb_build_object(
      'ownerId', new.owner_id, 'visibility', new.visibility, 'fields', to_jsonb(v_fields)));
  end if;
  return new;
end $$;
drop trigger if exists projects_emit_update_events on public.projects;
create trigger projects_emit_update_events after update of title, description, category on public.projects
  for each row execute function public.events_on_project_update();

-- Tags: um evento por projeto afetado em cada comando (não um por tag).
-- Transition tables não aceitam mais de um tipo de comando por trigger, por isso são três.
create or replace function public.events_on_project_tags()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_project record;
begin
  for v_project in
    select distinct p.id, p.owner_id, p.visibility
    from public.projects p
    where p.deleted_at is null and p.id in (
      select project_id from changed_rows
    )
  loop
    perform public.emit_event('project.updated', v_project.id, jsonb_build_object(
      'ownerId', v_project.owner_id, 'visibility', v_project.visibility, 'fields', jsonb_build_array('tags')));
  end loop;
  return null;
end $$;
drop trigger if exists project_tags_emit_insert on public.project_tags;
create trigger project_tags_emit_insert after insert on public.project_tags
  referencing new table as changed_rows for each statement execute function public.events_on_project_tags();
drop trigger if exists project_tags_emit_update on public.project_tags;
create trigger project_tags_emit_update after update on public.project_tags
  referencing new table as changed_rows for each statement execute function public.events_on_project_tags();
drop trigger if exists project_tags_emit_delete on public.project_tags;
create trigger project_tags_emit_delete after delete on public.project_tags
  referencing old table as changed_rows for each statement execute function public.events_on_project_tags();

create or replace function public.events_on_mentor_profile()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT'
     or new.position is distinct from old.position or new.specialties is distinct from old.specialties
     or new.bio is distinct from old.bio or new.steam_areas is distinct from old.steam_areas then
    perform public.emit_event('mentor.updated', null, jsonb_build_object('mentorId', new.user_id));
  end if;
  return new;
end $$;
drop trigger if exists mentor_profiles_emit_events on public.mentor_profiles;
create trigger mentor_profiles_emit_events after insert or update on public.mentor_profiles
  for each row execute function public.events_on_mentor_profile();

revoke all on function public.events_on_project_update(), public.events_on_project_tags(),
  public.events_on_mentor_profile() from public, anon, authenticated;
