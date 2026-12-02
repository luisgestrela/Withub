-- Fase 1 · Idempotência do worker
-- Cada evento tratado é registrado pela chave event.id; uma segunda entrega do mesmo
-- evento é reconhecida e ignorada. RLS ligada e nenhuma política: só a service_role
-- (backend) lê e escreve aqui.
create table if not exists public.processed_events (
  event_id uuid primary key,
  event_type text not null,
  processed_at timestamptz not null default now()
);
alter table public.processed_events enable row level security;
revoke all on table public.processed_events from anon, authenticated;
grant select, insert, delete on table public.processed_events to service_role;
