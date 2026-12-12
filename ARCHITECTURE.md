# Arquitetura

## Visão geral

```
┌────────────────────────────┐
│ Next.js (Netlify)          │
│  App Router + React        │
│  Route Handlers (Node)     │
└───────────┬────────────────┘
            │ Supabase JS (cookies / service role)
            ▼
┌────────────────────────────┐        ┌──────────────────────────┐
│ Supabase                   │        │ Google Drive API         │
│  Postgres + RLS            │        │  service account         │
│  Auth                      │        │  entrada / processados   │
│  fila em processing_jobs   │        │  temp (OCR)              │
└───────────▲────────────────┘        └────────────▲─────────────┘
            │ claim/enqueue RPC                     │
┌───────────┴────────────────┐                      │
│ Worker                     │──────────────────────┘
│  Netlify Background Fn     │
│  ou processo Node          │
└────────────────────────────┘
```

- O **navegador** nunca fala com o Google Drive nem vê a service role.
- O **servidor Next** valida sessão/perfil, executa regras de cobrança, gera PDFs e serve
  arquivos autenticados.
- O **worker** processa NFDs: baixa o PDF, extrai texto (com OCR quando necessário), valida,
  grava no banco e move o arquivo para a pasta de processados.
- O **Postgres** é a fila. Não há Redis/BullMQ: `processing_jobs` + `FOR UPDATE SKIP LOCKED`
  oferece reserva atômica sem infraestrutura extra.

## Estrutura de pastas

```
src/app/(app)         páginas protegidas
src/app/api           APIs internas
src/components        UI por domínio
src/lib/core          regras puras, sem I/O, testadas
src/lib/server        serviços com I/O (Drive, worker, PDF, importação)
src/lib/supabase      browser / server / admin clients
supabase/migrations   schema + RLS + fila
worker/               worker standalone
netlify/functions     funções agendadas
tests/                Vitest
```

## Fluxos

### Autenticação

1. `middleware.ts` renova a sessão do Supabase via cookies e bloqueia rotas.
2. Sem usuário → `/login`. Com perfil inativo → `/login?error=inactive`.
3. APIs internas chamam `requireUser()` (sessão + perfil ativo) ou `requireAdmin()`.
4. RLS reforça o isolamento no banco. A service role é usada apenas em rotas de servidor
   administrativas, fila e worker.

### Cobrança

```
UI (form) ──POST/PATCH──▶ /api/charges
                            │ requireUser
                            │ zod schema
                            │ getBusinessSettings (ICMS, pallet)
                            │ computeCharge (centavos)
                            │ insert charge + charge_nhbs
                            │ insert charge_events + activity_logs
                            ▼
                          JSON
```

- As mensagens são recalculadas a cada edição; nada é editado manualmente.
- O rateio e os textos são persistidos para consulta e PDF, mas sempre podem ser recalculados.
- Aprovar/emitir são ações explícitas com validação (aprovação exige NHB).

### NFD (assíncrona)

```
Sincronizar Drive ─▶ lista PDFs da pasta de entrada
                     ├─ cria documents
                     ├─ classifica pelo nome (segmento)
                     ├─ cria nfds (aguardando)
                     └─ enqueue_job('nfd.process', dedupe='nfd:<id>')

Worker ─▶ claim_processing_jobs (SKIP LOCKED)
          ├─ baixa PDF (service account)
          ├─ pdf-parse
          ├─ se vazio: Drive convert sem OCR
          ├─ se vazio: Drive convert com OCR
          ├─ extractNfdData
          ├─ valida / detecta duplicidade
          ├─ grava nfd + cliente
          ├─ move PDF para processados
          ├─ registra nfd_processing_events
          └─ conclui job
```

- Reserva atômica: jobs travados são recuperados após 10 minutos.
- Falhas: até 3 tentativas com backoff (30s, 60s, 90s, limitado a 5 min).
- Reprocessamento usa a mesma dedupe key enquanto o job anterior está pendente/rodando.
- Download de PDF exige que o `drive_file_id` exista em `documents`; não é possível usar a rota
  para acessar arquivos arbitrários da conta.

### Importação

```
upload ─▶ parse (xlsx / papaparse)
          ├─ detecta cabeçalho e sugere mapeamento
          ├─ valida linhas com o mapeamento sugerido
          ├─ grava import_batches + import_rows
          └─ envia o original ao Drive (se configurado)

commit ─▶ revalida com o mapeamento escolhido
          ├─ detecta duplicidades (arquivo e banco)
          ├─ cria cobranças válidas via o mesmo serviço das APIs
          └─ grava resultado por linha + relatório
```

## Decisões

| Decisão | Justificativa |
|---|---|
| Valores em centavos | evitar erros de arredondamento e garantir rateio exato |
| Regras puras em `lib/core` | testáveis sem banco e reutilizáveis no cliente (prévia) |
| Drive como storage | PDFs continuam na origem; o banco guarda metadados e IDs |
| Fila no Postgres | sem Redis, com reserva atômica e retry persistente |
| Worker separado do request | Netlify serverless não suporta OCR/download longos |
| PDFs com `pdf-lib` | geração no servidor sem dependência de browser |
| Service account | acesso não interativo e independente de usuários |
| RLS + APIs | defesa em profundidade |
| Mapeamento explícito na importação | planilhas reais variam; não confiar em posição de coluna |

## Limitações conhecidas

- `pdf-parse` é síncrono e pode consumir memória em PDFs muito grandes; o limite prático é o
  timeout do worker (13 min na função Netlify).
- OCR depende do Google Drive e da cota da service account; PDFs mal digitalizados podem exigir
  revisão manual.
- Os extratores de NFD são heurísticos e cobrem os layouts do código original.
- O importador lê a primeira aba de arquivos XLSX.
- Não há edição concorrente otimista; o uso previsto é de poucos usuários.
- A sincronização automática roda no máximo a cada 5 minutos.

## Segurança

- Cookies HTTP-only do Supabase; nenhum token em `localStorage`.
- APIs com validação zod e checagem de perfil.
- RLS em todas as tabelas; históricos sem update/delete.
- Rotas de arquivo verificam o registro do documento antes de buscar no Drive.
- Segredos somente em variáveis de ambiente de servidor.
- `/api/worker/run` aceita sessão ativa ou `x-worker-secret` (quando `WORKER_SECRET` definido).

## Observabilidade

- `nfd_processing_events`: cada passo do processamento.
- `charge_events`: auditoria de criação, edição e emissão.
- `activity_logs`: ações de usuário e sistema.
- `processing_jobs.last_error`: falha por job, com tentativas.
- Configurações → Integrações: diagnóstico ao vivo do Drive.
