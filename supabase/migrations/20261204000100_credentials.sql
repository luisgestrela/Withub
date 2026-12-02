-- Fase 3A · Credenciais verificáveis
-- Quando um projeto é aprovado ou publicado, o servidor emite a licença WH-AAAA-XXXXXX como
-- credencial assinada (Open Badges 3.0 / W3C Verifiable Credential, JWT Ed25519) e muda o
-- status da licença para 'issued'. A verificação pública passa só pela API (com limite de
-- requisições), por isso esta tabela não é exposta ao navegador.

create table if not exists public.project_credentials (
  project_id text primary key references public.projects(id) on delete cascade,
  license_code text not null,
  credential jsonb not null,
  jwt text not null,
  kid text not null,
  issued_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.project_credentials enable row level security;
revoke all on public.project_credentials from anon, authenticated;
grant select, insert, update on public.project_credentials to service_role;

-- O servidor muda o status da licença ao emitir a credencial.
grant update (status) on public.project_licenses to service_role;
