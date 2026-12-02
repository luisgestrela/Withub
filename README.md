# WitHub

Aplicação React/Vite conectada ao Supabase. Autenticação usa Supabase Auth; dados de perfis, projetos, feed, comentários, mentorias, reuniões, notificações e chat usam PostgreSQL/RPCs com RLS; imagens e arquivos usam Supabase Storage.

## Estrutura

```
src/
  app/            App.jsx: rotas e guardas de acesso (estudante / mentor)
  pages/
    public/       Landing (/) e Register (/entrar: cadastro e login)
    student/      painel, meus projetos, explorar STEAM, novo projeto
    mentor/       painel, projetos, explorar, conexões, indicadores, perfil, chat
    shared/       feed, publicação e notificações (os dois perfis)
  components/
    layout/       AppShell (barra lateral + topo), PortalHeader, Footer, navs
    ui/           Logo, Avatar, botões de status, chips, campos de formulário
    feed/ chat/ mentoring/ project/ auth/
  services/       Supabase, autenticação, API e consultas (sem mudanças de lógica)
  styles/         index.css: tokens e classes do sistema (.card, .btn-primary…)
docs/             plano, entregas, migração do Supabase e mídia do TCC
server/           API Gateway Express (Render)
  src/core/       config, auth (JWKS), erros, logger (pino), cache (memória | Redis), fila (pgmq), eventos, Sentry
  src/modules/    feed/ (feed paginado e handlers de eventos), legacy/ (rotas antigas como aliases)
  src/app.js      monta o gateway e registra os módulos
  src/index.js    sobe a API (e o worker, com RUN_WORKER=true)
  src/worker.js   consome a fila withub_events
supabase/         schema.sql (esquema inicial) e migrations/ (uma mudança por arquivo)
```

Cores da marca (`tailwind.config.js`): navy `#003C5F`, azul `#0B5FFF`, violeta do logo `#6425F0`. Fontes: Familjen Grotesk (títulos), Inter (texto), IBM Plex Mono (números e rótulos).

## Configuração local

Crie um `.env` a partir de `.env.example` com as credenciais do Supabase. Esse arquivo é ignorado pelo Git. O navegador recebe somente `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`; `SUPABASE_SECRET_KEY` nunca é importada pelo frontend.

```bash
npm install
npm run dev
```

Reinicie o Vite ao alterar o `.env`. A chave secreta só pode ser usada por um backend confiável.

## Banco

O esquema aplicado está versionado em [`supabase/schema.sql`](./supabase/schema.sql). Ele cria o esquema inicial e não importa as antigas contas ou projetos de demonstração. O código não apaga registros do Supabase. Os dados de exemplo que antes eram gerados no navegador foram removidos; as categorias STEAM continuam como dados de referência.

Leia [`docs/MIGRACAO_SUPABASE.md`](./docs/MIGRACAO_SUPABASE.md) para a revisão do esquema, detalhes de segurança e limites conhecidos.

Mudanças posteriores ficam em [`supabase/migrations/`](./supabase/migrations), uma por arquivo, com data no nome. Aplique em ordem, depois do `schema.sql` (SQL Editor do Supabase ou `supabase db push`):

| Migration | O que faz |
| --- | --- |
| `20261202000100_feed_keyset_index.sql` | Índice da paginação do feed |
| `20261202000200_event_queue.sql` | Extensão `pgmq`, filas `withub_events` e `withub_events_dlq` e funções da fila (só `service_role`) |
| `20261202000300_event_triggers.sql` | Triggers que publicam os eventos de domínio a partir das RPCs, sem mudar as RPCs |
| `20261202000400_processed_events.sql` | Tabela de idempotência do worker (RLS ligada, sem acesso do navegador) |

Se a migration da fila falhar por permissão, ative **Integrations → Queues** no painel do Supabase e rode de novo.

## Build

```bash
npm run build
npm run preview
```

## Backend (`server/`)

API Gateway Express entre o frontend e o Supabase, organizada como monolito modular (`core/` + `modules/`). Valida o token de login via JWKS, lê dados do usuário com o token dele (RLS) e só usa a chave administrativa depois de checar a permissão.

| Rota | O que faz |
| --- | --- |
| `GET /health/live` | Health check leve do Render |
| `GET /health` | Checa banco, fila e cache; responde 503 se banco ou fila falharem |
| `GET /api/v1/feed?cursor=&limit=20&category=` | Feed público paginado (keyset por `published_at desc, id desc`), `{ items, nextCursor }`; padrão 20, máximo 100 |
| `GET /api/feed` | Alias antigo (até 500 itens), mantido até todos os clientes migrarem |
| `GET /api/mentors` | Diretório de mentores com cache de 60 s |
| `GET /api/projects/:id/files/:fileId/download` | Confere a permissão (RLS) e assina o download de arquivo restrito |

Comportamento comum a todas as rotas:

- **Validação:** entrada validada com Zod; erros sempre como `{ "error": "mensagem em português" }`.
- **Request id:** toda resposta traz `x-request-id` (o frontend envia um por chamada); o mesmo id aparece nos logs e no Sentry.
- **Limites:** 120 req/min por IP e 300 req/min por usuário logado (`RATE_LIMIT_IP_PER_MIN`, `RATE_LIMIT_USER_PER_MIN`).
- **Cache:** em memória sem `REDIS_URL`; no Redis (Upstash) com `REDIS_URL`, para sobreviver ao "sono" do plano free. Mantém o *single flight*. Se o Redis cair, a leitura segue sem cache.
- **Logs:** JSON com `pino` (nível, request id, user id, rota, duração).
- **Sentry:** `SENTRY_DSN` no backend e `VITE_SENTRY_DSN` no frontend, com `release` = commit do deploy (`RENDER_GIT_COMMIT`).

Se `VITE_API_URL` não estiver definido, ou a API estiver fora do ar, o frontend volta a falar direto com o Supabase, com a mesma paginação.

### Fila de eventos

As RPCs continuam iguais; triggers no banco publicam eventos na fila `withub_events` (Supabase Queues/pgmq) na mesma transação da mudança. Formato: `{ id, type, version, occurredAt, actorId, projectId?, payload }`, definido em `server/src/core/events.js`.

Tipos: `project.created`, `project.published`, `project.evaluated`, `mentorship.requested`, `mentorship.accepted`, `mentorship.ended`, `feedback.sent`, `meeting.scheduled`, `comment.created`, `message.sent`.

O worker (`server/src/worker.js`) funciona assim:

- lê a fila em lotes e despacha cada evento para o handler do seu tipo;
- é idempotente pela chave `event.id` (tabela `processed_events`);
- quando um handler falha, tenta de novo com backoff de 10, 20, 40 e 80 s;
- na 5ª falha, move o evento para `withub_events_dlq`.

Nesta fase os handlers só registram o evento no log. No plano free do Render o worker roda dentro da API (`RUN_WORKER=true`). Como processo separado: `npm run worker`.

```bash
cd server && npm install && npm run dev   # API em http://localhost:3000
npm test                                   # feed, worker, gateway, auth e CORS
```

O CI (`.github/workflows/ci.yml`) roda lint, build e os testes do backend em todo pull request.

## Deploy no Render

1. Suba o projeto (com `render.yaml` na raiz) para o GitHub.
2. Render → **New → Blueprint** → escolha o repositório. Serão criados `withub-api` e `withub-web`.
3. Preencha as variáveis marcadas como secretas (veja `.env.example`). `ALLOWED_ORIGINS` = URL do `withub-web`; `VITE_API_URL` = URL do `withub-api`. Opcionais: `REDIS_URL` (Upstash), `SENTRY_DSN` e `VITE_SENTRY_DSN`.
4. No Supabase → Authentication → URL Configuration, adicione a URL do `withub-web` em *Site URL* / *Redirect URLs*.

No plano gratuito a API "dorme" após ~15 min sem uso e leva cerca de 30–60 s para acordar; nesse intervalo o frontend usa o Supabase direto (fallback), mas o `fresh` do cache só volta quando a API estiver ativa.
