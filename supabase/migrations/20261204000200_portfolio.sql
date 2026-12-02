-- Fase 3A · Portfólio com IA
-- Tabelas do portfólio (como especificado na Fase 3A), uso diário da IA e bucket privado
-- para PDF e imagem de compartilhamento de cada versão publicada.

create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  visibility text not null default 'private' check (visibility in ('private','link','public')),
  theme text not null default 'academico',
  published_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.portfolio_versions (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  status text not null default 'draft' check (status in ('generating','draft','published','failed')),
  content jsonb,
  model text,
  prompt_version text,
  input_hash text,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  -- Complementos da Fase 3A: seção sendo regenerada, motivo de falha e custo estimado.
  pending_section text,
  error text check (error is null or length(error) <= 500),
  cost_usd numeric(10, 6)
);
create index if not exists portfolio_versions_portfolio_idx on public.portfolio_versions(portfolio_id, created_at desc);

alter table public.portfolios drop constraint if exists portfolios_published_version_fk;
alter table public.portfolios add constraint portfolios_published_version_fk
  foreign key (published_version_id) references public.portfolio_versions(id) on delete set null;

create table if not exists public.portfolio_sources (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  source_type text not null check (source_type in ('profile','project','contribution','tag','license','mentorship','feedback','lattes_xml','github_repo','certificate')),
  source_ref text not null,
  snapshot jsonb not null,
  collected_at timestamptz not null default now(),
  -- Fontes coletadas para uma geração ficam presas à versão (os sourceIds da versão
  -- continuam válidos depois). Importações (Lattes, GitHub, certificados) ficam sem versão.
  version_id uuid references public.portfolio_versions(id) on delete cascade
);
create index if not exists portfolio_sources_portfolio_idx on public.portfolio_sources(portfolio_id, version_id);

create table if not exists public.portfolio_endorsements (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  project_id text not null references public.projects(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  note text check (length(note) <= 280),
  created_at timestamptz not null default now(),
  unique (portfolio_id, project_id, mentor_id)
);

-- Uso da IA por usuário (limites diários e custo estimado por chamada).
create table if not exists public.portfolio_ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('generate','section')),
  version_id uuid references public.portfolio_versions(id) on delete set null,
  model text,
  input_tokens integer,
  output_tokens integer,
  cost_usd numeric(10, 6),
  created_at timestamptz not null default now()
);
create index if not exists portfolio_ai_usage_user_day_idx on public.portfolio_ai_usage(user_id, kind, created_at desc);

drop trigger if exists portfolios_touch_updated_at on public.portfolios;
create trigger portfolios_touch_updated_at before update on public.portfolios for each row execute function public.touch_updated_at();

-- Versão publicada é imutável.
create or replace function public.portfolio_versions_immutable()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.status = 'published' then
    raise exception 'Versão publicada não pode ser alterada.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists portfolio_versions_immutable on public.portfolio_versions;
create trigger portfolio_versions_immutable before update on public.portfolio_versions
  for each row execute function public.portfolio_versions_immutable();

-- Mentor que aprovou o projeto (decisão "approved" registrada por evaluate_project).
create or replace function public.mentor_approved_project(p_project_id text, p_mentor_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.project_history h
    where h.project_id = p_project_id and h.kind = 'decision' and h.to_stage = 'approved' and h.author_id = p_mentor_id
  );
$$;

-- Portfólio com versão publicada e visível por link ou publicamente.
create or replace function public.portfolio_is_published(p_portfolio_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.portfolios p where p.id = p_portfolio_id and p.visibility in ('link','public') and p.published_version_id is not null);
$$;

alter table public.portfolios enable row level security;
alter table public.portfolio_versions enable row level security;
alter table public.portfolio_sources enable row level security;
alter table public.portfolio_endorsements enable row level security;
alter table public.portfolio_ai_usage enable row level security;

-- portfolios: o dono vê e edita o seu; todos veem os publicados (link ou público).
drop policy if exists portfolios_owner_all on public.portfolios;
create policy portfolios_owner_all on public.portfolios for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists portfolios_public_read on public.portfolios;
create policy portfolios_public_read on public.portfolios for select to anon, authenticated
  using (visibility in ('link','public') and published_version_id is not null);

-- portfolio_versions: o dono vê e edita rascunhos; todos veem só a versão publicada.
drop policy if exists portfolio_versions_owner_read on public.portfolio_versions;
create policy portfolio_versions_owner_read on public.portfolio_versions for select to authenticated
  using (exists (select 1 from public.portfolios p where p.id = portfolio_id and p.owner_id = auth.uid()));
drop policy if exists portfolio_versions_owner_update on public.portfolio_versions;
create policy portfolio_versions_owner_update on public.portfolio_versions for update to authenticated
  using (status = 'draft' and exists (select 1 from public.portfolios p where p.id = portfolio_id and p.owner_id = auth.uid()))
  with check (status = 'draft' and exists (select 1 from public.portfolios p where p.id = portfolio_id and p.owner_id = auth.uid()));
drop policy if exists portfolio_versions_public_read on public.portfolio_versions;
create policy portfolio_versions_public_read on public.portfolio_versions for select to anon, authenticated
  using (status = 'published' and exists (
    select 1 from public.portfolios p where p.id = portfolio_id and p.published_version_id = portfolio_versions.id and p.visibility in ('link','public')));

-- portfolio_sources: só o dono.
drop policy if exists portfolio_sources_owner_read on public.portfolio_sources;
create policy portfolio_sources_owner_read on public.portfolio_sources for select to authenticated
  using (exists (select 1 from public.portfolios p where p.id = portfolio_id and p.owner_id = auth.uid()));

-- portfolio_endorsements: dono do portfólio e o mentor veem; todos veem os de portfólio publicado;
-- só o mentor que aprovou o projeto (de um portfólio que é do dono do projeto) cria o endosso.
drop policy if exists portfolio_endorsements_read on public.portfolio_endorsements;
create policy portfolio_endorsements_read on public.portfolio_endorsements for select to anon, authenticated
  using (mentor_id = auth.uid() or public.portfolio_is_published(portfolio_id)
         or exists (select 1 from public.portfolios p where p.id = portfolio_id and p.owner_id = auth.uid()));
drop policy if exists portfolio_endorsements_mentor_insert on public.portfolio_endorsements;
create policy portfolio_endorsements_mentor_insert on public.portfolio_endorsements for insert to authenticated
  with check (mentor_id = auth.uid() and public.is_mentor() and public.mentor_approved_project(project_id, auth.uid())
    and exists (
      select 1 from public.portfolios pf join public.projects pr on pr.id = project_id
      where pf.id = portfolio_id and (pr.owner_id = pf.owner_id
        or exists (select 1 from public.project_contributors c where c.project_id = pr.id and c.profile_id = pf.owner_id))));
drop policy if exists portfolio_endorsements_mentor_delete on public.portfolio_endorsements;
create policy portfolio_endorsements_mentor_delete on public.portfolio_endorsements for delete to authenticated
  using (mentor_id = auth.uid());

-- portfolio_ai_usage: o usuário vê o próprio uso.
drop policy if exists portfolio_ai_usage_own_read on public.portfolio_ai_usage;
create policy portfolio_ai_usage_own_read on public.portfolio_ai_usage for select to authenticated using (user_id = auth.uid());

-- Privilégios: criação de versões, fontes e publicação passam pelo servidor.
grant select on public.portfolios, public.portfolio_versions, public.portfolio_endorsements to anon, authenticated;
grant update (slug, visibility, theme) on public.portfolios to authenticated;
grant delete on public.portfolios to authenticated;
grant update (content) on public.portfolio_versions to authenticated;
grant select on public.portfolio_sources, public.portfolio_ai_usage to authenticated;
grant insert, delete on public.portfolio_endorsements to authenticated;
grant all on public.portfolios, public.portfolio_versions, public.portfolio_sources, public.portfolio_endorsements, public.portfolio_ai_usage to service_role;

revoke all on function public.portfolio_versions_immutable() from public, anon, authenticated;
grant execute on function public.mentor_approved_project(text, uuid), public.portfolio_is_published(uuid) to anon, authenticated;

-- PDF e imagem OG de cada versão publicada (só o servidor lê e grava).
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('withub-portfolio-renders', 'withub-portfolio-renders', false, 10485760, array['application/pdf','image/png'])
on conflict (id) do nothing;
