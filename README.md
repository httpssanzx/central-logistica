# Central Logística

Sistema web interno para centralizar cobranças, NFDs, documentos e automações de uma
transportadora. Substitui as planilhas e os scripts do Google Apps Script por uma aplicação
Next.js com Supabase (Postgres + Auth) e Google Drive.

> **Princípio do projeto:** nada de botão decorativo ou processamento simulado. A fila de NFDs
> é real (`processing_jobs` + worker), os PDFs são baixados do Drive pelo back-end e as regras de
> cobrança são as mesmas do script original, com testes automatizados.

## Funcionalidades

- **Dashboard** com indicadores reais de cobranças, NFDs, documentos e alertas.
- **Cobranças** com todas as regras do Apps Script: paletização, descarga, diária/estadia,
  pernoite, armazenagem, ICMS, veículo, mensagens J/K/L, rateio por NHB e PDF.
- **NFDs** com sincronização do Drive, fila assíncrona, OCR via Google Drive, extração de
  número/data/valor/cliente/UF/NFO, deduplicação, revisão manual, reprocessamento e download.
- **Documentos** centralizados, com prévia e download protegidos.
- **E-mails de B.O.** com siglas, múltiplos destinatários, normalização e consulta rápida.
- **Importação** CSV/XLSX com mapeamento de colunas, prévia, validação, duplicidades e relatório.
- **Relatórios** por período/status/tipo/cliente, com exportação CSV e PDF.
- **Configurações** de parâmetros, usuários, fila, diagnóstico do Drive e logs.

## Tecnologias

- Next.js 15 (App Router) + React 19 + TypeScript
- Tailwind CSS + componentes próprios no estilo shadcn/ui + Lucide
- Supabase (Postgres, Auth e RLS)
- Google Drive API (REST, service account) para armazenamento dos PDFs
- Netlify (site + Background Functions agendadas) ou worker Node standalone
- Vitest (regras de negócio)

## Requisitos

- Node.js 22+
- Conta no Supabase
- Projeto no Google Cloud com Drive API e service account
- (Opcional) Netlify CLI para deploy local

## 1. Instalar dependências

```powershell
npm install
```

## 2. Configurar o ambiente

```powershell
Copy-Item .env.example .env.local
```

Preencha `.env.local`:

| Variável | Obrigatória | Descrição |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | sim | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | sim | Chave pública (anon) |
| `SUPABASE_SERVICE_ROLE_KEY` | sim | Chave de serviço, usada só no servidor |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY` **ou** `GOOGLE_SERVICE_ACCOUNT_JSON` | sim | Credencial da service account |
| `DRIVE_FOLDER_ENTRADA_ID` | sim | Pasta onde os PDFs de NFD chegam |
| `DRIVE_FOLDER_PROCESSADOS_ID` | sim | Pasta para onde os PDFs processados são movidos |
| `DRIVE_FOLDER_TEMP_ID` | não | Pasta temporária da conversão/OCR |
| `DRIVE_FOLDER_IMPORTACOES_ID` | não | Pasta onde os arquivos originais de importação são preservados |
| `WORKER_SECRET` | não | Segredo para acionar `/api/worker/run` por serviço externo |

Nunca coloque `SUPABASE_SERVICE_ROLE_KEY` ou chaves do Google em variáveis `NEXT_PUBLIC_*`.

Detalhes do Drive: [GOOGLE_DRIVE.md](GOOGLE_DRIVE.md).

## 3. Configurar o Supabase

1. Crie um projeto em https://supabase.com.
2. Abra **SQL Editor** e execute, nesta ordem, o conteúdo de:
   1. `supabase/migrations/20261211000100_init.sql`
   2. `supabase/migrations/20261211000200_auth_rls_queue.sql`
3. Confirme em **Table Editor** que as tabelas foram criadas (`charges`, `nfds`,
   `processing_jobs`, etc.).

Alternativa via CLI:

```powershell
npx supabase link --project-ref SEU_PROJECT_REF
npx supabase db push
```

### Primeiro administrador

O sistema só libera acesso para e-mails autorizados. Para o primeiro admin:

```sql
insert into public.authorized_emails (email, full_name, role)
values ('seu-email@empresa.com.br', 'Seu Nome', 'admin')
on conflict (email) do update set role = 'admin';
```

Depois, em **Authentication → Users → Add user**, crie o usuário com e-mail e senha e marque
**Auto Confirm User**. O trigger `handle_new_user` cria o perfil já ativo como administrador.
Os demais usuários podem ser liberados em **Configurações → Usuários** dentro do sistema.

## 4. Configurar o Google Drive

Siga [GOOGLE_DRIVE.md](GOOGLE_DRIVE.md). Resumo:

1. Ative a Google Drive API no Google Cloud.
2. Crie uma service account e uma chave JSON.
3. Compartilhe as pastas de entrada/processados com o e-mail da service account (Editor).
4. Copie os IDs das pastas para o `.env.local`.

## 5. Rodar localmente

```powershell
npm run dev
```

Abra http://localhost:3000. Sem variáveis de ambiente, o sistema mostra a página `/setup`.

## 6. Executar os testes

```powershell
npm test          # regras de negócio (Vitest)
npm run typecheck # TypeScript
```

Coberturas atuais: ICMS, formatação monetária, mensagens de cobrança, dias de armazenagem,
distribuição de centavos, validação de NHB, extração de NFD, duplicidade, normalização de
e-mails e assinatura por sigla.

## 7. Worker e processamento em segundo plano

A rota de UI apenas **enfileira** ou executa um lote curto. O processamento pesado (download,
leitura, OCR, validação) acontece na fila `processing_jobs`.

### Opção A — worker standalone (recomendado para uso contínuo)

```powershell
npm run worker        # loop contínuo, polling de 15s
npm run worker:once   # processa um lote e encerra
```

Pode ser hospedado em qualquer serviço Node 22 (Render, Railway, Fly.io, VPS). Configure as
mesmas variáveis de ambiente.

### Opção B — Netlify Background Functions

O projeto inclui:

- `netlify/functions/nfd-worker-background.mts` — processa a fila a cada minuto (até ~13 min
  por execução).
- `netlify/functions/nfd-sync-background.mts` — sincroniza a pasta de entrada a cada 5 minutos
  quando `nfd_auto_sync` estiver ativo.

### Opção C — endpoint externo

```powershell
curl -X POST https://SEU-SITE.netlify.app/api/worker/run `
  -H "x-worker-secret: SEU_WORKER_SECRET" `
  -H "Content-Type: application/json" `
  -d "{\"limit\":2}"
```

## 8. Gerar a versão de produção

```powershell
npm run build
npm start
```

## 9. Publicar no Netlify

1. Suba o projeto para um repositório Git.
2. No Netlify: **Add new site → Import an existing project**.
3. Build command `npm run build`, publish directory `.next` (o `netlify.toml` já define).
4. Configure as variáveis de ambiente (as mesmas do `.env.local`).
5. Faça o deploy. O plugin `@netlify/plugin-nextjs` é instalado automaticamente.
6. Confira em **Functions** se `nfd-worker-background` e `nfd-sync-background` apareceram e se
   os agendamentos estão ativos.

Detalhes, limites e checklist: [DEPLOY.md](DEPLOY.md).

## Estrutura do projeto

```
src/
  app/
    (app)/           páginas autenticadas (dashboard, cobranças, NFDs, ...)
    api/             route handlers (charges, nfds, drive, imports, settings, ...)
    login/ setup/    autenticação e guia inicial
  components/        UI e componentes de cada módulo
  lib/
    core/            regras puras e testáveis (cobranças, dinheiro, NFD, e-mails)
    server/          serviços de servidor (Drive, worker, PDF, relatórios, importação)
    supabase/        clients browser/server/admin
supabase/migrations/ SQL versionado
worker/              worker Node standalone
netlify/functions/   Background Functions agendadas
tests/               testes Vitest
```

## Documentação

- [ARCHITECTURE.md](ARCHITECTURE.md) — fluxos e decisões de arquitetura
- [DATABASE.md](DATABASE.md) — tabelas, relacionamentos, índices, RLS e fila
- [BUSINESS_RULES.md](BUSINESS_RULES.md) — regras migradas do Apps Script e desvios conscientes
- [GOOGLE_DRIVE.md](GOOGLE_DRIVE.md) — configuração da service account e pastas
- [DEPLOY.md](DEPLOY.md) — Netlify, Supabase e operação
- [CLAUDE.md](CLAUDE.md) — estado do desenvolvimento e guia de continuidade

## Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| Redireciona para `/setup` | faltam `NEXT_PUBLIC_SUPABASE_*` | configure o `.env.local` e reinicie |
| Login diz "conta não liberada" | e-mail fora de `authorized_emails` | libere em Configurações ou SQL |
| Sincronização falha | pastas não compartilhadas com a service account | veja GOOGLE_DRIVE.md |
| NFD fica "aguardando" | worker não está rodando | `npm run worker` ou função Netlify |
| OCR não roda | conversão no Drive falhou / cota | verifique logs do worker e a pasta temp |
| Fila com falha repetida | PDF corrompido ou sem texto | abra a NFD e use revisão manual |
| PDF não baixa | arquivo removido do Drive | o registro permanece; revise o documento |

## Segurança

- Rotas internas protegidas por middleware + validação de perfil ativo nas APIs.
- RLS ativa em todas as tabelas; escritas administrativas usam a service role somente no servidor.
- Downloads de arquivos só são servidos para documentos registrados e usuários autenticados.
- Nenhuma credencial privada é enviada ao navegador.
