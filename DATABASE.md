# Banco de dados

Banco: **Supabase Postgres**. Migrations versionadas em `supabase/migrations/`.

## Enums

| Enum | Valores |
|---|---|
| `app_role` | `admin`, `member` |
| `charge_type` | `paletizacao`, `descarga`, `diaria`, `pernoite`, `armazenagem` |
| `charge_status` | `falta_cobrar`, `aprovado`, `cancelado` |
| `nfd_status` | `aguardando`, `processando`, `processado`, `revisao`, `falhou`, `duplicado` |
| `nfd_segment` | `bettanin_superpro`, `sanremo_ordene` |
| `document_category` | `nfd`, `importacao`, `comprovante`, `outro` |
| `job_status` | `pending`, `running`, `done`, `failed` |
| `import_status` | `preview`, `importing`, `imported`, `failed` |
| `import_row_status` | `valid`, `invalid`, `duplicate`, `imported` |

## Tabelas

### Perfis e acesso

**profiles** — espelho de `auth.users`.

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | uuid PK | FK `auth.users`, cascade |
| `email` | text | lowercase, único |
| `full_name` | text | |
| `role` | app_role | default `member` |
| `is_active` | boolean | default **false**; precisa ser liberado |
| timestamps | | |

**authorized_emails** — lista de e-mails que podem ativar o perfil.

| Coluna | Tipo |
|---|---|
| `email` | text PK, lowercase |
| `full_name` | text |
| `role` | app_role |
| `created_by` | uuid → profiles |

Triggers:

- `on_auth_user_created` → cria `profiles`; ativa somente se o e-mail estiver autorizado.
- `on_authorized_email_created` (insert **ou update**) → ativa perfil existente e sincroniza papel.

### Clientes e NHBs

**clients** — nome normalizado único, UF opcional.

**nhbs** — catálogo de códigos único, `notes`.

### Cobranças

**charges**

| Coluna | Tipo | Observação |
|---|---|---|
| `client_id` / `client_name` | uuid / text | cliente pode ser texto livre |
| `nf_text` | text | texto original das NFs |
| `nhb_text` | text | lista normalizada para busca |
| `type` | charge_type | |
| `ticket_text` | text | ticket/período global |
| `total_cents` | bigint | valor em centavos |
| `status` | charge_status | |
| `issued` / `issued_at` | boolean / timestamptz | emissão |
| `icms_basis_points` | int | snapshot da configuração |
| `icms_cents` | bigint | ICMS calculado |
| `total_with_icms_cents` | bigint | total + ICMS |
| `collection_message` | text | coluna J |
| `issuance_messages` | text | coluna K |
| `issuance_with_value_messages` | text | coluna L |
| `storage_days` | int | armazenagem |
| `vehicle` | text | diária/estadia |
| `legacy_sheet` / `legacy_row` | text / int | rastreio de importação antiga |

**charge_nhbs** — um registro por NHB da cobrança.

| Coluna | Tipo |
|---|---|
| `charge_id` | uuid → charges (cascade) |
| `position` | int; único por cobrança |
| `nhb_code` | text |
| `ticket_text` | text |
| `allocated_cents` | bigint |
| `message_k` / `message_l` | text |
| `color_legacy` | text (reservado) |

**charge_events** — histórico imutável (`action`, `details` jsonb, `user_id`).

### Documentos e NFDs

**documents**

| Coluna | Tipo | Observação |
|---|---|---|
| `drive_file_id` | text único | ID no Google Drive |
| `drive_folder_id` | text | pasta atual |
| `name` | text | nome original |
| `mime_type`, `size_bytes`, `checksum` | | metadados |
| `category` | document_category | `nfd`, `importacao`, ... |
| `folder_kind` | text | `entrada`, `processados`, `importacoes` |
| `drive_created_at`, `drive_modified_at`, `web_view_link` | | Drive |
| `related_charge_id` | uuid → charges | associação opcional |
| `status` | text | status operacional |

**nfds**

| Coluna | Tipo | Observação |
|---|---|---|
| `document_id` | uuid único → documents | 1:1 |
| `segment` | nfd_segment | grupo |
| `normalized_nfd` | text | número normalizado |
| `nfd_number` | text | número extraído |
| `issue_date` | date | |
| `value_cents` | bigint | |
| `client_id` / `client_name` | uuid / text | |
| `uf` | char(2) | |
| `nfo_number`, `occurrence` | text | |
| `status` | nfd_status | |
| `duplicate_of` | uuid → nfds | |
| `extraction_source` | text | `texto`, `conversao_drive`, `ocr_drive` |
| `raw_text` | text | texto extraído (até ~200 KB) |
| `review_notes`, `reviewed_by`, `reviewed_at`, `processed_at` | | revisão |

Índice crítico:

```sql
create unique index nfds_active_number_per_segment
  on public.nfds (segment, normalized_nfd)
  where normalized_nfd is not null
    and normalized_nfd <> ''
    and status <> 'duplicado';
```

**nfd_processing_events** — timeline por NFD (`status`, `message`, `details`, `job_id`).

### Fila

**processing_jobs**

| Coluna | Tipo | Observação |
|---|---|---|
| `type` | text | `nfd.process` |
| `dedupe_key` | text | único entre pending/running |
| `payload` | jsonb | `{ nfdId, documentId, fileId }` |
| `status` | job_status | |
| `priority` | int | maior primeiro |
| `attempts` / `max_attempts` | int | retry |
| `available_at` | timestamptz | backoff |
| `locked_at` / `locked_by` | | reserva |
| `last_error` | text | |
| `finished_at` | timestamptz | |

### E-mails de B.O.

**bo_siglas** (`sigla` única, `description`, `active`) e **bo_recipients**
(`sigla_id` cascade, `email`, `name`, `active`, único por sigla+e-mail).

### Importação

**import_batches** — nome do arquivo, `drive_file_id`, `status`, contadores, `metadata`
(cabeçalhos, mapeamento, avisos, erros), `created_by`.

**import_rows** — `batch_id`, `row_number`, `raw` jsonb, `mapped` jsonb, `status`, `errors`
jsonb; único por lote+linha.

### Configuração e auditoria

**app_settings** — chave/valor jsonb:

| Chave | Padrão | Uso |
|---|---|---|
| `icms_basis_points` | `1200` | 12% |
| `pallet_unit_cents` | `4500` | R$ 45,00 |
| `processing_batch_size` | `5` | lote do worker |
| `nfd_auto_sync` | `false` | sincronização a cada 5 min |

**activity_logs** — `user_id`, `action`, `entity_type`, `entity_id`, `details`, timestamp.

## Funções

### `claim_processing_jobs(p_worker text, p_limit int)`

Reserva jobs atômicos com `FOR UPDATE SKIP LOCKED`, incrementa `attempts`, marca `running`.
Executável apenas por `service_role`.

### `enqueue_job(p_type, p_payload, p_dedupe_key, p_priority)`

Enfileira com idempotência por `dedupe_key` entre jobs pendentes/rodando. Executável apenas por
`service_role`.

### Helpers de RLS

- `is_active_user()` — perfil ativo do `auth.uid()`.
- `is_admin()` — perfil ativo e papel admin.

## RLS (resumo)

| Tabela | SELECT | INSERT/UPDATE/DELETE |
|---|---|---|
| profiles | próprio ou admin | update só admin |
| authorized_emails | admin | admin |
| clients, nhbs, charges, charge_nhbs, documents, nfds, bo_* , import_* | usuário ativo | usuário ativo |
| charge_events, nfd_processing_events, activity_logs | usuário ativo | insert usuário ativo; sem update/delete |
| app_settings | usuário ativo | admin |
| processing_jobs | usuário ativo | somente service_role |

`anon` não tem acesso às tabelas.

## Aplicar as migrations

SQL Editor do Supabase, na ordem:

1. `20261211000100_init.sql`
2. `20261211000200_auth_rls_queue.sql`

Ou:

```powershell
npx supabase link --project-ref SEU_REF
npx supabase db push
```

## Consultas úteis

Fila:

```sql
select status, count(*) from public.processing_jobs group by status;
select id, type, status, attempts, last_error
from public.processing_jobs order by created_at desc limit 10;
```

NFD presa:

```sql
select id, nfd_number, status, updated_at
from public.nfds
where status in ('processando','aguardando')
order by updated_at;
```

Cobranças por status:

```sql
select status, issued, count(*), sum(total_cents) / 100.0 as total_reais
from public.charges group by status, issued;
```

## Manutenção

- Não altere valores em `charge_nhbs` sem recalcular a cobrança: use a interface/API.
- `raw_text` pode ocupar espaço; é limitado a ~200 KB por NFD.
- Para reprocessar em massa, atualize o status e enfileire jobs com `enqueue_job`
  (`dedupe_key = 'nfd:<id>'`) — nunca insira jobs duplicados manualmente.
- Backups: use o backup automático do Supabase e exporte periodicamente as tabelas principais.
