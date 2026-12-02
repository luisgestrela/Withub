-- Fase 1 · Feed paginado
-- Índice para a paginação keyset do feed público: (published_at desc, id desc).
create index if not exists projects_feed_keyset_idx
  on public.projects (visibility, published_at desc, id desc)
  where deleted_at is null;
