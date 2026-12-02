-- Testes da Fase 2 (pgTAP). Rode com: supabase test db
-- Busca respeitando visibilidade e tolerando erro de digitação, RLS das tabelas novas,
-- chat só para membros e Storage bloqueando arquivo não escaneado.
begin;
select plan(24);

-- ── Dados de teste ────────────────────────────────────────────────────
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'estudante@withub.test'),
  ('a0000000-0000-4000-8000-000000000002', 'outra@withub.test'),
  ('a0000000-0000-4000-8000-000000000003', 'mentor@withub.test')
on conflict do nothing;
update public.profiles set full_name = 'Bia Estudante', role = 'student' where id = 'a0000000-0000-4000-8000-000000000001';
update public.profiles set full_name = 'Outra Estudante', role = 'student' where id = 'a0000000-0000-4000-8000-000000000002';

insert into public.projects (id, owner_id, title, description, category, visibility, published_at) values
  ('p-teste-publico', 'a0000000-0000-4000-8000-000000000001', 'Robótica educacional com Arduino', 'Kit de baixo custo para escolas.', 'technology', 'public', now()),
  ('p-teste-privado', 'a0000000-0000-4000-8000-000000000001', 'Robótica secreta', 'Rascunho.', 'technology', 'private', null);
insert into public.project_tags (project_id, tag_type, label) values ('p-teste-publico', 'skill', 'Eletrônica');

-- ── Busca ─────────────────────────────────────────────────────────────
select ok((select search_document is not null from public.projects where id = 'p-teste-publico'), 'search_document é preenchido');
select ok((select search_text like '%eletronica%' from public.projects where id = 'p-teste-publico'), 'tags entram no texto de busca, sem acento');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';

select ok(exists(select 1 from public.search_projects('robotica', null, null, 20) where id = 'p-teste-publico'), '"robotica" encontra "Robótica" no título');
select ok(exists(select 1 from public.search_projects('eletronica', null, null, 20) where id = 'p-teste-publico'), 'busca encontra pela tag');
select ok(exists(select 1 from public.search_projects('robotca', null, null, 20) where id = 'p-teste-publico'), 'erro de uma letra ainda encontra');
select ok(not exists(select 1 from public.search_projects('robotica', null, null, 20) where id = 'p-teste-privado'), 'projeto privado de outra pessoa não aparece');
select is((select count(*)::int from public.search_projects('r', null, null, 20)), 0, 'consulta com 1 letra não devolve nada');
select ok(not exists(select 1 from public.search_projects('robotica', 'arts', null, 20)), 'filtro por área STEAM funciona');

set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select ok(exists(select 1 from public.search_projects('robotica', null, null, 20) where id = 'p-teste-privado'), 'dono encontra o próprio projeto privado');
reset role;

-- ── RLS das tabelas novas ─────────────────────────────────────────────
select ok((select relrowsecurity from pg_class where oid = 'public.push_subscriptions'::regclass), 'push_subscriptions com RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.notification_preferences'::regclass), 'notification_preferences com RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.notification_deliveries'::regclass), 'notification_deliveries com RLS');
select ok(not has_table_privilege('authenticated', 'public.notification_deliveries', 'select'), 'navegador não lê o registro de envios');

insert into public.notification_preferences (user_id, kind, channel, enabled) values ('a0000000-0000-4000-8000-000000000001', 'mentorship', 'email', false);
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('a0000000-0000-4000-8000-000000000001', 'https://push.test/1', 'k', 'a');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.notification_preferences), 0, 'usuário não vê preferências de outro');
select is((select count(*)::int from public.push_subscriptions), 0, 'usuário não vê inscrições de push de outro');
select throws_ok($$insert into public.notification_preferences (user_id, kind, channel, enabled) values ('a0000000-0000-4000-8000-000000000001', 'feedback', 'email', false)$$,
  '42501', null, 'usuário não grava preferência em nome de outro');
reset role;

select throws_ok($$insert into public.notification_preferences (user_id, kind, channel, enabled) values ('a0000000-0000-4000-8000-000000000002', 'feedback', 'in_app', false)$$,
  '23514', null, 'aviso dentro do site não pode ser desligado');

-- ── Chat ──────────────────────────────────────────────────────────────
select ok(has_function_privilege('authenticated', 'public.unread_count()', 'execute'), 'unread_count disponível para usuários');
select ok(not has_function_privilege('anon', 'public.list_messages(uuid,text,int)', 'execute'), 'visitante não lista mensagens');
select ok(not public.can_join_chat_topic('chat:nao-e-uuid'), 'tópico inválido é recusado');
select ok(exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages'), 'messages está no Realtime');

-- ── Mídia ─────────────────────────────────────────────────────────────
insert into public.project_restricted_files (project_id, storage_path, original_name, file_size_bytes, scan_status)
  values ('p-teste-publico', 'p-teste-publico/a.zip', 'a.zip', 10, 'clean');
set local role authenticated;
select is((select scan_status from public.project_restricted_files where storage_path = 'p-teste-publico/a.zip'), 'clean', 'service/migração define o status');
reset role;
select ok(exists(select 1 from pg_policies where policyname = 'withub_project_files_read_authorized' and qual like '%scan_status%'), 'Storage exige arquivo escaneado para download');

-- ── Reuniões ──────────────────────────────────────────────────────────
select is((select count(*)::int from cron.job where jobname in ('withub-meeting-reminders','withub-weekly-digest','withub-media-cleanup')), 3, 'tarefas agendadas no pg_cron');

select * from finish();
rollback;
