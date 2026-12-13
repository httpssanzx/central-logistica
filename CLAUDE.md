# CLAUDE.md — contexto de desenvolvimento

Este arquivo existe para que outra sessão do Claude Code (ou um desenvolvedor) consiga continuar o
projeto sem reconstruir o planejamento. Mantenha-o atualizado ao concluir etapas.

## Objetivo

Sistema web interno de uma transportadora para substituir planilhas, Google Apps Script e Drive
manual por uma única plataforma: cobranças, NFDs, documentos, e-mails de B.O., importação,
relatórios e configurações.

Uso previsto: poucos usuários internos (1 admin + eventual colega). Não é multiempresa e não
precisa escalar para milhares de usuários, mas exige autenticação, RLS, integridade e
processamento real.

## Stack

- Next.js 15 App Router, React 19, TypeScript
- Tailwind CSS (design system próprio no estilo shadcn/ui), Lucide
- Supabase (Postgres + Auth + RLS)
- Google Drive API via service account (REST + JWT, sem SDK `googleapis`)
- Fila no Postgres (`processing_jobs` + `SKIP LOCKED`) + worker
- Netlify (Next plugin + Background Functions) ou worker Node
- Vitest

## Estrutura

```
src/app/(app)          páginas protegidas
src/app/api            APIs (charges, nfds, drive, emails, imports, reports, settings, users, jobs, worker, health)
src/components         UI (app shell, charges, nfds, emails, imports, settings, ui)
src/lib/core           regras puras: charges, money, nhb, nfd, emails, labels, storage-days, types
src/lib/server         auth, admin, google-drive, nfd-processor, nfd-extractor,
                       charges-service, pdf, reports, imports, settings, env helpers
src/lib/supabase       browser, server, admin
supabase/migrations    2 arquivos (schema + RLS/fila)
worker/worker.mts      loop standalone
netlify/functions      nfd-worker-background.mts, nfd-sync-background.mts
tests                  5 arquivos, 39 testes
```

## Estado atual (2026-12-13)

### Concluído

- Migration inicial completa (tabelas, enums, índices, triggers, settings padrão).
- Migration de auth/RLS/fila: perfil automático por e-mail autorizado, helpers, `claim_processing_jobs`,
  `enqueue_job`, políticas.
- Login, logout, middleware, página `/setup`, proteção de rotas e APIs.
- Shell com menu lateral, topbar, responsividade, toasts, drawers, tabelas e estados vazios.
- Dashboard com contagens reais, valor pendente, alertas, atividades e fluxo de NFDs.
- Cobranças: regras completas (ICMS, paletização, descarga, diária/estadia, pernoite,
  armazenagem, veículo, J/K/L, rateio por NHB, dias, PDF individual/consolidado, eventos).
- NFDs: sincronização do Drive, classificação por nome, fila real, worker, `pdf-parse`, Drive
  convert/OCR, extração, deduplicação, revisão manual, reprocessamento, visualização/download.
- Documentos: listagem, filtros, vínculo com NFD, prévia e download autenticados.
- E-mails de B.O.: siglas, destinatários, consulta por sigla, normalização, CRUD.
- Importação CSV/XLSX: detecção de cabeçalho, mapeamento, validação, duplicidades, relatório,
  preservação do original no Drive.
- Relatórios com filtros e exportação CSV/PDF.
- Configurações: parâmetros, usuários (criar/autorizar/ativar/papel), fila com retry, diagnóstico
  do Drive, logs.
- Worker standalone + duas Background Functions agendadas + sync automática opcional.
- Testes de regras (39) e typecheck limpos.
- Documentação: README, ARCHITECTURE, DATABASE, BUSINESS_RULES, GOOGLE_DRIVE, DEPLOY, .env.example.

### Pendente / depende de credenciais

- **Não foi executado contra um Supabase real nem contra o Drive real** porque o ambiente de
  desenvolvimento não possui credenciais. É obrigatório fazer o smoke test em DEPLOY.md §4.
- Validar os extratores de NFD com PDFs reais das duas operações (incluindo digitalizados).
- Confirmar com o usuário as dúvidas listadas em BUSINESS_RULES.md §5 (principalmente pernoite).
- Rodar `npm run build` após qualquer alteração final e testar no Netlify.

## Comandos

```powershell
npm install
npm run dev
npm test
npm run typecheck
npm run build
npm start
npm run worker
npm run worker:once
```

Aplicar migrations no Supabase (SQL Editor, nesta ordem):

1. `supabase/migrations/20261211000100_init.sql`
2. `supabase/migrations/20261211000200_auth_rls_queue.sql`

## Variáveis de ambiente

Obrigatórias: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`.

Storage: crie um bucket privado chamado **`pdfs`** no Supabase Dashboard → Storage.
Não há variável extra — o acesso usa a service role key. Aplique a migration
`20261212000100_storage.sql` para adicionar `documents.storage_path`.

Opcional: `WORKER_SECRET`.

> **Migração 2026-12-12:** o armazenamento de PDFs saiu do Google Drive para o
> Supabase Storage. As variáveis `GOOGLE_*` e `DRIVE_FOLDER_*` não são mais
> necessárias e devem ser removidas do Netlify (eram o motivo do erro de deploy de
> 4KB). O código antigo de Drive (`src/lib/server/google-drive.ts` e rotas
> `api/drive/oauth/*`) ficou como legado não utilizado.

Nunca commitar `.env.local` nem chaves. A service role só é usada no servidor/worker.

## Decisões que não devem ser revertidas sem discussão

1. **Centavos inteiros** em todo cálculo e persistência (`bigint`), com `splitCents` no rateio.
2. **Sem dependência de cor de célula**: associação NHB↔ticket é explícita em `charge_nhbs` e
   `ticketText` por NHB.
3. **Mensagens preservadas após emissão** (diferente do script antigo que limpava K/L).
4. **Fila real no Postgres**, sem status apenas visual. Processamento pesado nunca no request.
5. **PDFs no Drive**, banco guarda metadados; download passa por rota autenticada.
6. **Regras puras em `lib/core`**, sem I/O, cobertas por testes; UI usa `computeCharge` para
   prévia e o servidor recalcula ao salvar.
7. **RLS em tudo**; APIs validam perfil. Admin usa service role apenas em ações administrativas.
8. **Drive REST próprio** para evitar dependência pesada de `googleapis`.

## Armadilhas conhecidas

- `pdf-parse` é carregado dinamicamente; importar `pdf-parse/lib/pdf-parse.js` evita o bloco de
  debug do pacote.
- O worker usa `SUPABASE_SERVICE_ROLE_KEY`; sem ela, `claim_processing_jobs` não é executável
  (revogado de `authenticated`).
- `is_active` começa **false**: sem `authorized_emails` ou ação do admin, o login redireciona para
  `?error=inactive`.
- O trigger de autorização roda em INSERT **e UPDATE**; se editar a migration, mantenha isso.
- `service_role` precisa dos GRANTs da migration `20261213000100_service_role_grants.sql`;
  sem eles, uploads/worker falham com `permission denied for table ...`.
- `documents.drive_file_id` era NOT NULL; os inserts gravam o `storage_path` nele e a migration
  `20261213000200_documents_storage_only.sql` remove a obrigatoriedade.
- `npm run worker` usa `worker/worker.mts`; mantenha a extensão `.mts` (ESM), senão o tsx compila
  em CJS e o top-level await quebra.
- A sincronização do armazenamento lê PDFs em `entrada/` e na raiz do bucket; o `storage_path`
  gravado deve ser o caminho completo (`entrada/arquivo.pdf`), nunca só o nome.
- O `Netlify` impõe timeout curto em funções síncronas; `/api/worker/run` reduz o orçamento
  quando `process.env.NETLIFY === "true"`. Não aumente sem testar.
- Jobs `running` ficam elegíveis para recuperação após 10 minutos (ver `recoverStaleJobs`).
- A dedupe key de NFD é `nfd:<nfdId>`; reprocessar enquanto um job está pendente reutiliza o job.
- Busca textual usa `.or(...)` com o termo sanitizado (remove `,()%`); não reintroduza sem escapar.
- O importador lê apenas a primeira aba XLSX e limita 1.000 linhas.

## Onde mexer

| Necessidade | Arquivo |
|---|---|
| Regra de cobrança/mensagem | `src/lib/core/charges.ts` + testes |
| Extração de NFD | `src/lib/core/nfd.ts` + `src/lib/server/nfd-extractor.ts` |
| Fila/processamento | `src/lib/server/nfd-processor.ts` |
| Storage (Supabase) | `src/lib/server/storage.ts` + rotas `api/storage` |
| Drive (legado, não usado) | `src/lib/server/google-drive.ts` |
| Importação | `src/lib/server/imports.ts` + rotas `api/imports` |
| Schema/RLS | `supabase/migrations` (nunca altere migration aplicada; crie nova) |
| Design tokens | `tailwind.config.ts`, `src/app/globals.css` |

## Próximos passos sugeridos

1. Configurar `.env.local` e aplicar migrations (incluindo `20261212000100_storage.sql`).
2. Criar o primeiro admin e validar login/perfil inativo.
3. Criar o bucket privado `pdfs` no Supabase Storage e rodar o diagnóstico em Configurações.
4. Processar PDFs reais de cada grupo e ajustar heurísticas se necessário (com testes).
5. Testar importação com uma planilha real e conferir o relatório de erros.
6. Rodar `npm run build`, publicar no Netlify e validar Background Functions.
7. Revisar as dúvidas de BUSINESS_RULES.md com o usuário.
