-- Fase 3B · Administradores
-- O papel de administrador NÃO é um campo do perfil (que o usuário pode editar):
-- fica numa tabela própria, sem nenhuma permissão de escrita para o navegador.
-- Só quem tem acesso ao banco (SQL Editor) ou a chave de serviço cria um admin:
--
--   insert into public.admins (user_id, note) values ('<uuid do usuário>', 'Equipe WitHub');

create table if not exists public.admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;
revoke all on table public.admins from anon, authenticated;
grant select on table public.admins to authenticated; -- a política abaixo limita à própria linha
grant select, insert, delete on table public.admins to service_role;

drop policy if exists admins_read_self on public.admins;
create policy admins_read_self on public.admins for select to authenticated using (user_id = auth.uid());

-- Usada por políticas RLS, views e RPCs de moderação.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;
