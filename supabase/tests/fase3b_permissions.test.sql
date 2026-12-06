-- Testes da Fase 3B (pgTAP). Rode com: supabase test db
-- Matching (pgvector) fechado ao navegador e filtro de mentores no limite; administradores
-- fora do alcance do usuário; moderação (pending/approved/hidden) nas tabelas, views e RPCs;
-- views materializadas de indicadores só para o servidor.
begin;
select plan(34);

-- ── Pessoas ───────────────────────────────────────────────────────────
-- S1 dono do projeto de robótica · S2 autor do comentário · S3 outro estudante
-- M1 mentora de robótica · M2 mentor de robótica no limite · M3 mentor de artes · A admin
insert into auth.users (id, email) values
  ('f0000000-0000-4000-8000-000000000001', 's1-3b@withub.test'),
  ('f0000000-0000-4000-8000-000000000002', 's2-3b@withub.test'),
  ('f0000000-0000-4000-8000-000000000003', 's3-3b@withub.test'),
  ('f0000000-0000-4000-8000-0000000000a1', 'm1-3b@withub.test'),
  ('f0000000-0000-4000-8000-0000000000a2', 'm2-3b@withub.test'),
  ('f0000000-0000-4000-8000-0000000000a3', 'm3-3b@withub.test'),
  ('f0000000-0000-4000-8000-0000000000ff', 'admin-3b@withub.test')
on conflict do nothing;
update public.profiles set full_name = 'Estudante Um', role = 'student' where id in ('f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-0000000000ff');
update public.profiles set full_name = 'Mentor Teste', role = 'mentor' where id in ('f0000000-0000-4000-8000-0000000000a1', 'f0000000-0000-4000-8000-0000000000a2', 'f0000000-0000-4000-8000-0000000000a3');
insert into public.mentor_profiles (user_id, position, specialties, steam_areas) values
  ('f0000000-0000-4000-8000-0000000000a1', 'Engenheira', '{Robótica educacional}', '{engineering}'),
  ('f0000000-0000-4000-8000-0000000000a2', 'Engenheiro', '{Robótica}', '{engineering}'),
  ('f0000000-0000-4000-8000-0000000000a3', 'Artista', '{Pintura}', '{arts}')
on conflict (user_id) do update set specialties = excluded.specialties, steam_areas = excluded.steam_areas;

-- ── Projetos ──────────────────────────────────────────────────────────
insert into public.projects (id, owner_id, title, description, category, visibility, seeking_mentor) values
  ('p-3b-robo', 'f0000000-0000-4000-8000-000000000001', 'Braço robótico', 'Braço com Arduino.', 'engineering', 'private', true),
  ('p-3b-busy1', 'f0000000-0000-4000-8000-000000000003', 'Rover', 'Rover.', 'engineering', 'private', false),
  ('p-3b-busy2', 'f0000000-0000-4000-8000-000000000003', 'Drone', 'Drone.', 'engineering', 'private', false);
insert into public.projects (id, owner_id, title, description, category, visibility, published_at) values
  ('p-3b-pub', 'f0000000-0000-4000-8000-000000000001', 'Horta', 'Horta automatizada.', 'science', 'public', now());
-- Projeto já publicado antes da moderação entrar: liberado para o teste de comentários.
update public.projects set moderation_status = 'approved' where id = 'p-3b-pub';

-- M2 já tem 2 mentorias em andamento.
insert into public.mentorships (project_id, mentor_id, status, initiator, role, responded_at, accepted_at, started_at) values
  ('p-3b-busy1', 'f0000000-0000-4000-8000-0000000000a2', 'active', 'student', 'Mentor responsável', now(), now(), now()),
  ('p-3b-busy2', 'f0000000-0000-4000-8000-0000000000a2', 'accepted', 'student', 'Mentor responsável', now(), now(), null);

-- ── Matching ──────────────────────────────────────────────────────────
-- Vetor de teste: só as duas primeiras dimensões preenchidas.
create function pg_temp.vec(a float, b float) returns extensions.vector language sql as $$
  select ('[' || array_to_string(array[a, b] || array_fill(0::float, array[1022]), ',') || ']')::extensions.vector
$$;
insert into public.embeddings (entity_type, entity_id, model, vector, content_hash) values
  ('project', 'p-3b-robo', 'voyage-3.5', pg_temp.vec(1, 0), 'h'),
  ('mentor', 'f0000000-0000-4000-8000-0000000000a1', 'voyage-3.5', pg_temp.vec(0.95, 0.1), 'h'),
  ('mentor', 'f0000000-0000-4000-8000-0000000000a2', 'voyage-3.5', pg_temp.vec(1, 0), 'h'),
  ('mentor', 'f0000000-0000-4000-8000-0000000000a3', 'voyage-3.5', pg_temp.vec(0.3, 1), 'h');

select ok((select relrowsecurity from pg_class where oid = 'public.embeddings'::regclass), 'embeddings com RLS');
select ok(not has_table_privilege('authenticated', 'public.embeddings', 'select'), 'navegador não lê vetores');
select ok(not has_function_privilege('authenticated', 'public.match_mentors(text, text, int, int)', 'execute'), 'navegador não chama match_mentors');
select is((select mentor_id from public.match_mentors('p-3b-robo', 'voyage-3.5', 5, 2) limit 1),
  'f0000000-0000-4000-8000-0000000000a1'::uuid, 'projeto de robótica recebe a mentora de robótica primeiro');
select ok(not exists (select 1 from public.match_mentors('p-3b-robo', 'voyage-3.5', 5, 2) where mentor_id = 'f0000000-0000-4000-8000-0000000000a2'),
  'mentor no limite de mentorias não aparece');
select ok(exists (select 1 from public.match_mentors('p-3b-robo', 'voyage-3.5', 5, 5) where mentor_id = 'f0000000-0000-4000-8000-0000000000a2'),
  'com limite maior, o mesmo mentor volta a aparecer');
select is((select same_area from public.match_mentors('p-3b-robo', 'voyage-3.5', 5, 2) where mentor_id = 'f0000000-0000-4000-8000-0000000000a3'),
  false, 'mentor de outra área vem sem o bônus de área');

-- ── Administradores ───────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok($$insert into public.admins (user_id) values ('f0000000-0000-4000-8000-000000000003')$$, '42501', null, 'usuário não se torna admin');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'role', 'update'), 'papel do perfil continua fora do alcance do usuário');
select is(public.is_admin(), false, 'usuário comum não é admin');
reset role;
insert into public.admins (user_id, note) values ('f0000000-0000-4000-8000-0000000000ff', 'teste');

-- ── Moderação de comentários ──────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$insert into public.project_comments (id, project_id, user_id, body, moderation_status)
  values ('f1000000-0000-4000-8000-000000000001', 'p-3b-pub', 'f0000000-0000-4000-8000-000000000002', 'Comentário ofensivo de teste', 'approved')$$,
  'estudante comenta (tentando se autoaprovar)');
select is((select count(*)::int from public.project_comment_feed where id = 'f1000000-0000-4000-8000-000000000001'), 1, 'autor vê o próprio comentário pendente');
reset role;
select is((select moderation_status::text from public.project_comments where id = 'f1000000-0000-4000-8000-000000000001'), 'pending', 'comentário novo nasce pendente');

set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is((select count(*)::int from public.project_comments where id = 'f1000000-0000-4000-8000-000000000001'), 0, 'outro usuário não vê comentário pendente');
select is((select comment_count::int from public.project_feed where id = 'p-3b-pub'), 0, 'contador do feed ignora pendentes');
select ok(not has_function_privilege('authenticated', 'public.apply_moderation_result(text, text, boolean, text, text, text)', 'execute'), 'só o servidor aplica o resultado do classificador');
reset role;

-- Classificador oculta (worker, chave de serviço).
select is(public.apply_moderation_result('comment', 'f1000000-0000-4000-8000-000000000001', false, 'ofensivo', 'Insulto.'), 'hidden', 'classificador oculta');
select is(public.apply_moderation_result('comment', 'f1000000-0000-4000-8000-000000000001', false, 'ofensivo', 'Insulto.'), 'skipped', 'segunda entrega do mesmo evento não faz nada');
select is((select count(*)::int from public.moderation_queue where entity_id = 'f1000000-0000-4000-8000-000000000001'), 1, 'um único item na fila');

set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is((select count(*)::int from public.moderation_queue), 0, 'usuário comum não lê a fila');
select is((select count(*)::int from public.list_moderation_queue('all', null, null, 20)), 0, 'RPC da fila não devolve nada a quem não é admin');
select throws_ok($$select public.review_moderation_item((select id from public.moderation_queue limit 1), 'approve')$$, '42501', null, 'usuário comum não decide');
select isnt(public.report_content('project', 'p-3b-pub', 'spam', 'propaganda'), null, 'usuário denuncia projeto que vê');
select is(public.report_content('project', 'p-3b-pub', 'spam', 'de novo'), public.report_content('project', 'p-3b-pub', 'spam', ''), 'denúncia repetida não duplica');
select throws_ok($$select public.report_content('project', 'p-3b-robo', 'spam', '')$$, 'P0002', null, 'não denuncia projeto que não vê');

-- Administrador revisa.
set local request.jwt.claims to '{"sub":"f0000000-0000-4000-8000-0000000000ff","role":"authenticated"}';
select ok((select count(*)::int from public.list_moderation_queue('open', null, null, 20)) >= 2, 'admin vê a fila');
select lives_ok($$select public.review_moderation_item((select id from public.moderation_queue where entity_id = 'f1000000-0000-4000-8000-000000000001'), 'approve')$$, 'admin aprova');
set local request.jwt.claims to '{"sub":"f0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is((select count(*)::int from public.project_comment_feed where id = 'f1000000-0000-4000-8000-000000000001'), 1, 'comentário aprovado fica visível');
reset role;

-- ── Mensagens de grupo ────────────────────────────────────────────────
insert into public.conversations (id, type, name, created_by) values ('f2000000-0000-4000-8000-000000000001', 'group', 'Robótica', 'f0000000-0000-4000-8000-0000000000a1');
insert into public.conversation_members (conversation_id, user_id) values
  ('f2000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-0000000000a1'),
  ('f2000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-0000000000a3');
insert into public.messages (id, conversation_id, sender_id, kind, body) values
  ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-0000000000a1', 'text', 'Olá, grupo');
insert into public.conversations (id, type, direct_user_a, direct_user_b, created_by) values
  ('f2000000-0000-4000-8000-000000000002', 'direct', 'f0000000-0000-4000-8000-0000000000a1', 'f0000000-0000-4000-8000-0000000000a3', 'f0000000-0000-4000-8000-0000000000a1');
insert into public.messages (id, conversation_id, sender_id, kind, body) values
  ('f3000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-0000000000a1', 'text', 'Oi');
select is((select moderation_status::text from public.messages where id = 'f3000000-0000-4000-8000-000000000002'), 'approved', 'conversa direta não passa pelo classificador');

set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-4000-8000-0000000000a3","role":"authenticated"}';
select is((select count(*)::int from public.messages where id = 'f3000000-0000-4000-8000-000000000001'), 0, 'membro não vê mensagem de grupo pendente');
set local request.jwt.claims to '{"sub":"f0000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from public.messages where id = 'f3000000-0000-4000-8000-000000000001'), 1, 'autor vê a própria mensagem pendente');
reset role;

-- ── Projeto público ───────────────────────────────────────────────────
update public.projects set visibility = 'public', published_at = now(), stage = 'approved' where id = 'p-3b-robo';
set local role anon;
select is((select count(*)::int from public.project_feed where id = 'p-3b-robo'), 0, 'projeto recém-publicado não aparece antes da verificação');
reset role;

-- ── Indicadores ───────────────────────────────────────────────────────
select ok(not has_table_privilege('authenticated', 'public.analytics_mentor_indicators', 'select'), 'navegador não lê as views materializadas');
select lives_ok($$select public.refresh_analytics()$$, 'refresh das views materializadas');

select * from finish();
rollback;
