-- Fase 3A · Consentimento para tratamento por IA
-- Nova versão de documento ("ai-1") e registro do aceite em legal_consents, antes da
-- primeira geração de portfólio.

alter table public.legal_document_versions add column if not exists ai_processing_version text not null default 'ai-1'
  check (length(btrim(ai_processing_version)) between 1 and 40);
alter table public.legal_consents add column if not exists ai_processing_version text
  check (ai_processing_version is null or length(btrim(ai_processing_version)) between 1 and 40);

-- A unicidade passa a considerar também a versão de IA (o mesmo usuário pode ter o aceite
-- dos termos e, depois, o aceite de IA com as mesmas versões de termos e privacidade).
do $$
declare v_name text;
begin
  for v_name in
    select c.conname from pg_constraint c
    where c.conrelid = 'public.legal_consents'::regclass and c.contype = 'u'
  loop
    execute format('alter table public.legal_consents drop constraint %I', v_name);
  end loop;
end $$;
create unique index if not exists legal_consents_unique_versions
  on public.legal_consents (user_id, terms_version, privacy_version, coalesce(ai_processing_version, ''));

create or replace function public.accept_ai_processing()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.legal_document_versions%rowtype;
begin
  if auth.uid() is null then raise exception 'Faça login para continuar.' using errcode = '42501'; end if;
  select * into v from public.legal_document_versions where singleton;
  insert into public.legal_consents (user_id, terms_version, privacy_version, ai_processing_version)
  values (auth.uid(), v.terms_version, v.privacy_version, v.ai_processing_version)
  on conflict do nothing;
end $$;

create or replace function public.has_ai_consent()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.legal_consents c
    join public.legal_document_versions v on v.singleton
    where c.user_id = auth.uid() and c.ai_processing_version = v.ai_processing_version
  );
$$;

revoke all on function public.accept_ai_processing(), public.has_ai_consent() from public, anon;
grant execute on function public.accept_ai_processing(), public.has_ai_consent() to authenticated;
