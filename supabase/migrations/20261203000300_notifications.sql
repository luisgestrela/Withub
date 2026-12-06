-- Fase 2 · Notificações fora do site (e-mail e web push)
-- As notificações dentro do site continuam sendo criadas pelas RPCs (notify_user).
-- Aqui ficam as inscrições de push, as preferências e o registro de envios.

-- Tipos de aviso que o usuário pode configurar.
create or replace function public.notification_kinds()
returns text[] language sql immutable as $$
  select array['mentorship','feedback','evaluation','meeting','digest']::text[];
$$;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 1 and 200),
  auth text not null check (length(auth) between 1 and 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own_read on public.push_subscriptions;
create policy push_subscriptions_own_read on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists push_subscriptions_own_insert on public.push_subscriptions;
create policy push_subscriptions_own_insert on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists push_subscriptions_own_delete on public.push_subscriptions;
create policy push_subscriptions_own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;

-- Sem linha = padrão: in-app sempre, e-mail ligado, push desligado.
create table if not exists public.notification_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind = any (public.notification_kinds())),
  channel text not null check (channel in ('in_app', 'email', 'push')),
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, channel),
  check (channel <> 'in_app' or enabled) -- dentro do site é sempre ligado
);
alter table public.notification_preferences enable row level security;
drop policy if exists notification_preferences_own_read on public.notification_preferences;
create policy notification_preferences_own_read on public.notification_preferences for select to authenticated using (user_id = auth.uid());
drop policy if exists notification_preferences_own_insert on public.notification_preferences;
create policy notification_preferences_own_insert on public.notification_preferences for insert to authenticated with check (user_id = auth.uid());
drop policy if exists notification_preferences_own_update on public.notification_preferences;
create policy notification_preferences_own_update on public.notification_preferences for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.notification_preferences to authenticated;
grant select on public.notification_preferences to service_role;

-- Registro de cada envio: garante idempotência (um envio por evento, usuário e canal)
-- e o limite de 1 e-mail por tipo por hora. Só o servidor acessa.
create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  channel text not null check (channel in ('email', 'push')),
  status text not null check (status in ('sent', 'digest', 'skipped', 'failed')),
  summary text not null default '' check (length(summary) <= 500),
  digested_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, user_id, channel)
);
create index if not exists notification_deliveries_rate_idx on public.notification_deliveries(user_id, kind, channel, created_at desc);
create index if not exists notification_deliveries_digest_idx on public.notification_deliveries(user_id) where status = 'digest' and digested_at is null;
alter table public.notification_deliveries enable row level security;
revoke all on public.notification_deliveries from anon, authenticated;
grant select, insert, update on public.notification_deliveries to service_role;

-- Lembretes de reunião (que nenhuma RPC cria) entram na lista do site pelo servidor,
-- usando a mesma função das RPCs (com deduplicação).
grant execute on function public.notify_user(uuid, text, text, text, text, text) to service_role;
