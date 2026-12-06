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
| `20261203000100_search.sql` | `pg_trgm`, `unaccent`, coluna `search_document` (título A, tags B, descrição C) e RPCs `search_projects` e `search_mentors` |
| `20261203000200_chat_realtime.sql` | `messages` no Realtime, canais privados `chat:<id>` só para membros, `unread_count()` e `list_messages()` |
| `20261203000300_notifications.sql` | Tabelas `push_subscriptions`, `notification_preferences` e `notification_deliveries` |
| `20261203000400_media.sql` | `project_images.variants`, `project_restricted_files.scan_status`, eventos de upload e Storage só libera arquivo limpo |
| `20261203000500_meetings.sql` | `project_meetings.join_url` (sala Jitsi) e lembretes de 24 h e 1 h |
| `20261203000600_scheduled_jobs.sql` | `pg_cron`: lembretes (5 min), resumo semanal (segunda 12:00 UTC) e limpeza diária |

| `20261204000100_credentials.sql` | Tabela `project_credentials` (credencial assinada; só servidor) |
| `20261204000200_portfolio.sql` | `portfolios`, `portfolio_versions` (publicada é imutável), `portfolio_sources`, `portfolio_endorsements`, `portfolio_ai_usage` e bucket `withub-portfolio-renders` |
| `20261204000300_ai_consent.sql` | Versão `ai-1` em `legal_document_versions`, aceite em `legal_consents`, `accept_ai_processing()` e `has_ai_consent()` |
| `20261205000100_admins.sql` | Tabela `admins` (sem escrita pelo navegador) e `is_admin()` |
| `20261205000200_embeddings.sql` | `pgvector`, tabela `embeddings` (1024 dimensões, índice HNSW), RPC `match_mentors` (só `service_role`) e eventos `project.updated` / `mentor.updated` |
| `20261205000300_moderation.sql` | `moderation_status` em comentários, mensagens e projetos; `moderation_queue`; RPCs `report_content`, `review_moderation_item`, `list_moderation_queue` e `apply_moderation_result`; views e RLS mostram ao público só o que está `approved` |
| `20261205000400_analytics.sql` | Views materializadas dos indicadores, `refresh_analytics()` e `pg_cron` de hora em hora (`analytics.refresh`) |

Testes de permissão em SQL (pgTAP) ficam em `supabase/tests/` e rodam com `supabase test db`.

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
| `GET /api/projects/:id/files/:fileId/download` | Confere a permissão (RLS) e assina o download, só para arquivo escaneado e limpo (423 em verificação, 403 se infectado) |
| `GET /api/v1/search?q=&category=&type=project\|mentor&cursor=` | Busca de projetos (texto completo + trigram, tolera erro de digitação) ou de mentores |
| `GET/PUT /api/v1/notifications/preferences` | Preferências de e-mail e push por tipo de aviso |
| `POST/DELETE /api/v1/notifications/push-subscriptions` | Inscreve ou remove o navegador no web push |
| `GET /api/v1/meetings/:id/ics` | Convite `.ics` da reunião para quem pode vê-la |
| `GET /api/v1/verify/:code` | **Público.** Dados públicos da licença `WH-AAAA-XXXXXX`, status e credencial assinada (30 req/min por IP) |
| `GET /.well-known/jwks.json` | **Público.** Chave pública Ed25519 para validar as credenciais |
| `GET /api/v1/portfolio` | Situação do portfólio do estudante (versão atual, consentimento, uso do dia, importações) |
| `POST /api/v1/portfolio/consent` | Registra o consentimento para tratamento por IA |
| `POST /api/v1/portfolio/generate` | Coleta as fontes e enfileira a geração; dados iguais à última versão → devolve a existente sem chamar a IA |
| `GET/PATCH /api/v1/portfolio/versions/:id` | Rascunho com as fontes de cada item / salva edições |
| `POST /api/v1/portfolio/versions/:id/regenerate-section` | Regenera uma seção |
| `POST /api/v1/portfolio/versions/:id/publish` | Congela a versão e publica (`link` ou `public`) |
| `POST /api/v1/portfolio/import/lattes` · `/github` · `/certificate` | Importa XML do Lattes (2 MB), repositórios públicos do GitHub ou certificado em PDF (5 MB) |
| `DELETE /api/v1/portfolio` | Exclui portfólio, versões, fontes, endossos e arquivos (LGPD) |
| `GET /api/v1/p/:slug` · `/pdf` · `/og.png` | **Público.** Versão publicada em JSON, PDF e imagem 1200×630 (guardados por versão) |
| `GET /share/p/:slug` | **Público.** Link para redes sociais: HTML com Open Graph e JSON-LD que leva a `/p/:slug` |
| `POST /api/v1/portfolio/:id/endorsements` | Mentor que aprovou o projeto endossa (frase de até 280 caracteres) |
| `GET /api/v1/mentor/endorsement-requests` | Projetos aprovados pelo mentor, já em portfólios, ainda sem endosso |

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

No plano free do Render o worker roda dentro da API (`RUN_WORKER=true`). Como processo separado: `npm run worker`.

### Módulos da Fase 2

**Busca (`modules/search/`).** A interface `SearchProvider` está pronta para um futuro Meilisearch. Por enquanto só existe o provider Postgres. As telas Explorar STEAM, Explorar projetos (mentor) e Conexões buscam no servidor, com espera de 300 ms entre teclas.

**Chat em tempo real.** Usa Supabase Realtime: Postgres Changes em `messages`, filtrado pela conversa. O canal privado `chat:<id>` traz o "digitando" (Broadcast) e quem está online (Presence). As mensagens carregam de 50 em 50, e as mais antigas aparecem ao rolar para cima.

**Notificações (`modules/notifications/`).** O aviso dentro do site continua sendo criado pelas RPCs. Este módulo cuida de e-mail (Resend + React Email) e web push (VAPID + `public/sw.js`), respeitando as preferências de cada usuário:

- **Padrão:** no site sempre, e-mail ligado, push desligado.
- **Limite:** no máximo 1 e-mail por tipo por hora. O excesso entra no resumo semanal.
- **Templates:**
  - mentoria solicitada ou aceita;
  - feedback recebido;
  - projeto avaliado;
  - reunião agendada, com `.ics` anexo;
  - lembrete de reunião;
  - resumo semanal.
- **Tela de preferências:** Notificações → Preferências.

**Mídia (`modules/media/`).**

- Gera variantes WebP de 320, 768 e 1280 px sem EXIF. O feed usa as de 320 e 768.
- Avatar de 256 px: a foto sobe como arquivo, nunca como dataURL.
- Antivírus ClamAV nos arquivos restritos. Sem `CLAMAV_HOST`, os arquivos ficam bloqueados ("em verificação").
- Limpeza diária de arquivos órfãos, em simulação até `MEDIA_CLEANUP_DRY_RUN=false`.

Para reprocessar o que já existia antes da Fase 2:

```bash
cd server && node --env-file=../.env scripts/media-backfill.js   # --images ou --files para só um tipo
```

**Reuniões (`modules/meetings/`).** Toda reunião ganha uma sala Jitsi (`https://meet.jit.si/withub-<id>`) e um convite `.ics`. Os lembretes saem 24 h e 1 h antes, no site, por e-mail e por push.

### Módulos da Fase 3A

**Credenciais (`modules/credentials/`).** Quando um projeto é aprovado ou publicado, o worker emite a licença `WH-AAAA-XXXXXX` como credencial assinada:

- formato Open Badges 3.0 / W3C Verifiable Credential (JWT `vc+jwt`, Ed25519);
- a licença muda para `issued`;
- a chave pública fica em `/.well-known/jwks.json`;
- a página `/verificar/:code` mostra titular, projeto, data, status e quem aprovou, com QR code;
- o detalhe do projeto também mostra o QR.

Gere a chave com:

```bash
cd server && node scripts/generate-credential-key.js
```

**Portfólio com IA (`modules/portfolio/`).** O estudante gera um currículo no estilo Lattes em `/aluno/portfolio`. O fluxo é:

1. **Coleta:** reúne os dados com o token do próprio estudante (RLS). Nunca usa notas privadas de mentor, arquivos restritos nem e-mail.
2. **Geração:** roda na fila (`portfolio.generate.requested`), com o prompt `portfolio-v1` e saída estruturada pelo SDK oficial da Anthropic. Se o modelo recusar um pedido, o fallback do servidor da Anthropic tenta outro modelo na mesma chamada.
3. **Validação:** todo item precisa citar uma fonte existente e de tipo permitido na seção. Prêmio só vale com fonte do Lattes ou de certificado. Anos e códigos de licença precisam estar nas fontes. Títulos, datas e licenças são copiados pelo servidor.
4. **Revisão e publicação:** o estudante revisa no editor por seções, com a fonte de cada item, e publica uma versão imutável em `/p/:slug`, com PDF, QR code, imagem de compartilhamento e JSON-LD.

Limites por usuário por dia: 5 gerações e 20 regenerações de seção. Tokens e custo estimado ficam registrados por versão. Antes da primeira geração, o estudante dá consentimento explícito. Os testes da IA usam respostas gravadas (`server/test/fixtures/portfolio/`).

```bash
cd server && npm install && npm run dev   # API em http://localhost:3000
npm test                                   # feed, worker, gateway, auth e CORS
```

### Módulos da Fase 3B

**Matching de mentores (`modules/matching/`).** O worker gera um embedding (Voyage AI, `voyage-3.5`, 1024 dimensões) do projeto (título, descrição, tags e área) e do mentor (cargo, especialidades, bio e áreas STEAM). Isso acontece em `project.created`, `project.updated` e `mentor.updated`. Texto sem mudança não chama a IA de novo, porque o hash do conteúdo é guardado.

`GET /api/v1/projects/:id/mentor-suggestions` devolve os 5 mentores mais próximos por similaridade de cosseno, com o motivo da sugestão (especialidades e tags em comum, área STEAM):

- só o dono do projeto e mentores podem pedir as sugestões;
- mentores com `MATCHING_MAX_ACTIVE` mentorias aceitas ou ativas ficam de fora;
- mentores da mesma área do projeto ganham um bônus.

As sugestões aparecem no `NewProject` depois de salvar e no detalhe do projeto quando ele procura mentoria. O botão "Convidar" usa a RPC `invite_mentor`. A Anthropic não tem API de embeddings; por isso esta é a única chamada de IA fora do SDK da Anthropic (`fetch` direto, sem pacote novo).

Para gerar os embeddings do que já existia:

```bash
cd server && node --env-file=../.env scripts/embeddings-backfill.js            # projetos e mentores
cd server && node --env-file=../.env scripts/embeddings-backfill.js --dry-run  # só conta
```

**Moderação (`modules/moderation/`).** O worker classifica, antes de ficarem visíveis para os outros:

- comentários;
- mensagens de texto em grupos (conversas diretas e figurinhas não passam pelo classificador);
- título e descrição de projetos públicos, ao publicar e a cada edição.

O classificador usa `AI_MODERATION_MODEL` (padrão `claude-haiku-5-5`), com saída estruturada `{ allowed, category, reason }` e o mesmo cliente de IA do portfólio (`core/ai/`). Regras:

- o autor sempre vê o que escreveu, com o selo "em análise";
- recusa do modelo, saída incoerente ou erro na última tentativa deixam o conteúdo oculto até revisão humana;
- nada é apagado.

Qualquer usuário pode denunciar comentários e projetos. A denúncia entra na fila, mas não oculta nada sozinha. Administradores revisam a fila em `/admin/moderacao` (aprovar ou manter oculto). Crie um administrador pelo SQL Editor; não há como virar admin pelo app:

```sql
insert into public.admins (user_id, note) values ('<uuid do usuário>', 'Equipe WitHub');
```

**Indicadores (`modules/analytics/`).** Views materializadas, atualizadas de hora em hora pelo worker:

- projetos por etapa;
- tempo médio entre etapas;
- taxa de aprovação;
- mentorias ativas por mentor.

`GET /api/v1/analytics/mentor-indicators` devolve a linha do próprio mentor mais os agregados da plataforma, que não identificam ninguém. `/mentor/indicadores` lê dessa rota e, sem a API, volta ao cálculo ao vivo anterior.

**Analytics de produto (PostHog).** Eventos enviados: `signup_completed`, `project_created`, `mentorship_requested`, `project_published`, `portfolio_generated` e `portfolio_shared`. Regras:

- o SDK só é carregado depois do aceite no banner de cookies, e eventos anteriores são descartados;
- a escolha fica no `localStorage` e pode ser mudada em "Preferências de cookies";
- sem autocaptura e sem gravação de sessão;
- o usuário é identificado só pelo id interno.

Sem `VITE_POSTHOG_KEY` não há banner nem envio.

Os testes de IA usam respostas gravadas (`server/test/fixtures/ai/`). Na raiz, `npm test` roda os testes do frontend (consentimento de cookies).

O CI (`.github/workflows/ci.yml`) roda lint, build e os testes do frontend e do backend em todo pull request.

## Deploy no Render

1. Suba o projeto (com `render.yaml` na raiz) para o GitHub.
2. Render → **New → Blueprint** → escolha o repositório. Serão criados `withub-api` e `withub-web`.
3. Preencha as variáveis marcadas como secretas (veja `.env.example`). `ALLOWED_ORIGINS` = URL do `withub-web`; `VITE_API_URL` = URL do `withub-api`. Opcionais: `REDIS_URL` (Upstash), `SENTRY_DSN`, `VITE_SENTRY_DSN`, `RESEND_API_KEY` + `EMAIL_FROM`, `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` (e `VITE_VAPID_PUBLIC_KEY`), `CLAMAV_HOST` e `PUBLIC_APP_URL`.

O ClamAV (`clamd`) precisa de cerca de 1 GB de RAM e não cabe no plano grátis do Render. Rode-o em um serviço à parte (um container `clamav/clamav` com a porta 3310 acessível só pela API) e aponte `CLAMAV_HOST` para ele.
4. No Supabase → Authentication → URL Configuration, adicione a URL do `withub-web` em *Site URL* / *Redirect URLs*.

No plano gratuito a API "dorme" após ~15 min sem uso e leva cerca de 30–60 s para acordar; nesse intervalo o frontend usa o Supabase direto (fallback), mas o `fresh` do cache só volta quando a API estiver ativa.
