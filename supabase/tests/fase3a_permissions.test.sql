-- Testes da Fase 3A (pgTAP). Rode com: supabase test db
-- Credenciais fora do alcance do navegador, RLS do portfólio, versão publicada imutável,
-- endosso só por quem aprovou e consentimento de IA.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'estudante3a@withub.test'),
  ('d0000000-0000-4000-8000-000000000002', 'outro3a@withub.test'),
  ('d0000000-0000-4000-8000-000000000003', 'mentor3a@withub.test'),
  ('d0000000-0000-4000-8000-000000000004', 'mentor3b@withub.test')
on conflict do nothing;
update public.profiles set full_name = 'Bia Estudante', role = 'student' where id = 'd0000000-0000-4000-8000-000000000001';
update public.profiles set full_name = 'Outro Estudante', role = 'student' where id = 'd0000000-0000-4000-8000-000000000002';
update public.profiles set full_name = 'Carlos Mentor', role = 'mentor' where id in ('d0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000004');

insert into public.projects (id, owner_id, title, description, category, visibility, published_at)
values ('p-3a', 'd0000000-0000-4000-8000-000000000001', 'Rover', 'Descrição', 'engineering', 'public', now());
insert into public.project_history (project_id, author_id, kind, summary, visibility, from_stage, to_stage)
values ('p-3a', 'd0000000-0000-4000-8000-000000000003', 'decision', 'Aprovou', 'shared', 'mentoring', 'approved');

-- ── Credenciais ───────────────────────────────────────────────────────
select ok((select relrowsecurity from pg_class where oid = 'public.project_credentials'::regclass), 'project_credentials com RLS');
select ok(not has_table_privilege('anon', 'public.project_credentials', 'select'), 'visitante não lê credenciais direto');
select ok(not has_table_privilege('authenticated', 'public.project_credentials', 'select'), 'usuário não lê credenciais direto');
select ok(has_column_privilege('service_role', 'public.project_licenses', 'status', 'update'), 'servidor muda o status da licença');

-- ── Portfólio ─────────────────────────────────────────────────────────
insert into public.portfolios (id, owner_id, slug) values ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'bia-teste');
insert into public.portfolio_versions (id, portfolio_id, status, content) values ('e0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000001', 'draft', '{"resumo":null}');

select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.portfolios'::regclass, 'public.portfolio_versions'::regclass, 'public.portfolio_sources'::regclass, 'public.portfolio_endorsements'::regclass, 'public.portfolio_ai_usage'::regclass)), 'tabelas do portfólio com RLS');

set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.portfolios), 0, 'outro usuário não vê portfólio privado');
select is((select count(*)::int from public.portfolio_versions), 0, 'outro usuário não vê rascunho');
select throws_ok($$insert into public.portfolio_versions (portfolio_id, status) values ('e0000000-0000-4000-8000-000000000001', 'published')$$, '42501', null, 'usuário não cria versão direto');

set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select count(*)::int from public.portfolio_versions), 1, 'dono vê o próprio rascunho');
select lives_ok($$update public.portfolio_versions set content = '{"resumo":{"text":"x","sourceIds":[]}}' where id = 'e0000000-0000-4000-8000-0000000000a1'$$, 'dono edita o conteúdo do rascunho');
select throws_ok($$update public.portfolio_versions set status = 'published' where id = 'e0000000-0000-4000-8000-0000000000a1'$$, '42501', null, 'dono não publica sem passar pelo servidor');
reset role;

-- Publicação (pelo servidor) e leitura pública
update public.portfolio_versions set status = 'published', published_at = now() where id = 'e0000000-0000-4000-8000-0000000000a1';
update public.portfolios set published_version_id = 'e0000000-0000-4000-8000-0000000000a1', visibility = 'link' where id = 'e0000000-0000-4000-8000-000000000001';
select throws_ok($$update public.portfolio_versions set content = '{}' where id = 'e0000000-0000-4000-8000-0000000000a1'$$, '42501', null, 'versão publicada é imutável');

set local role anon;
select is((select count(*)::int from public.portfolio_versions where status = 'published'), 1, 'visitante lê a versão publicada (link)');
reset role;

-- ── Endosso ───────────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok($$insert into public.portfolio_endorsements (portfolio_id, project_id, mentor_id) values ('e0000000-0000-4000-8000-000000000001', 'p-3a', 'd0000000-0000-4000-8000-000000000004')$$,
  '42501', null, 'mentor que não aprovou não endossa');
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$insert into public.portfolio_endorsements (portfolio_id, project_id, mentor_id, note) values ('e0000000-0000-4000-8000-000000000001', 'p-3a', 'd0000000-0000-4000-8000-000000000003', 'Trabalho sólido.')$$,
  'mentor que aprovou endossa');
reset role;

-- ── Consentimento de IA ───────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(public.has_ai_consent(), false, 'sem consentimento de IA no início');
select lives_ok($$select public.accept_ai_processing()$$, 'aceite do tratamento por IA');
select is(public.has_ai_consent(), true, 'consentimento registrado');
reset role;

select * from finish();
rollback;
