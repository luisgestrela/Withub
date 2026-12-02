-- Testes de permissão da Fase 1 (pgTAP). Rode com: supabase test db
-- Garante que a fila de eventos e a tabela de idempotência ficam fora do alcance do navegador.
begin;
select plan(14);

-- RLS ligada na tabela nova
select ok((select relrowsecurity from pg_class where oid = 'public.processed_events'::regclass), 'processed_events tem RLS ligada');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'processed_events'), 0, 'processed_events não tem política para usuários');

-- Navegador (anon/authenticated) não lê nem escreve processed_events
select ok(not has_table_privilege('anon', 'public.processed_events', 'select'), 'anon não lê processed_events');
select ok(not has_table_privilege('authenticated', 'public.processed_events', 'select'), 'authenticated não lê processed_events');
select ok(not has_table_privilege('authenticated', 'public.processed_events', 'insert'), 'authenticated não grava processed_events');

-- Funções da fila: só service_role executa
select ok(not has_function_privilege('authenticated', 'public.queue_read(int,int)', 'execute'), 'authenticated não lê a fila');
select ok(not has_function_privilege('anon', 'public.queue_read(int,int)', 'execute'), 'anon não lê a fila');
select ok(not has_function_privilege('authenticated', 'public.queue_archive(bigint)', 'execute'), 'authenticated não arquiva eventos');
select ok(not has_function_privilege('authenticated', 'public.queue_dead_letter(bigint,jsonb,text)', 'execute'), 'authenticated não move eventos para a DLQ');
select ok(not has_function_privilege('authenticated', 'public.emit_event(text,text,jsonb,int)', 'execute'), 'authenticated não publica eventos direto');
select ok(has_function_privilege('service_role', 'public.queue_read(int,int)', 'execute'), 'service_role lê a fila');

-- Filas criadas
select ok(exists(select 1 from pgmq.list_queues() where queue_name = 'withub_events'), 'fila withub_events existe');
select ok(exists(select 1 from pgmq.list_queues() where queue_name = 'withub_events_dlq'), 'fila withub_events_dlq existe');

-- Triggers de evento instaladas nas tabelas
select is((select count(*)::int from pg_trigger where tgname in (
  'projects_emit_events','project_history_emit_events','mentorships_emit_events',
  'project_meetings_emit_events','project_comments_emit_events','messages_emit_events') and not tgisinternal), 6, 'as 6 triggers de evento estão instaladas');

select * from finish();
rollback;
