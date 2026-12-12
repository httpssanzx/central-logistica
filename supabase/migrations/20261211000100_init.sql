-- =============================================================================
-- Central Logística — migration inicial
-- Execute no Supabase (SQL Editor) ou via `supabase db push`.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('admin', 'member');
create type public.charge_type as enum ('paletizacao', 'descarga', 'diaria', 'pernoite', 'armazenagem');
create type public.charge_status as enum ('falta_cobrar', 'aprovado', 'cancelado');
create type public.nfd_status as enum ('aguardando', 'processando', 'processado', 'revisao', 'falhou', 'duplicado');
create type public.nfd_segment as enum ('bettanin_superpro', 'sanremo_ordene');
create type public.document_category as enum ('nfd', 'importacao', 'comprovante', 'outro');
create type public.job_status as enum ('pending', 'running', 'done', 'failed');
create type public.import_status as enum ('preview', 'importing', 'imported', 'failed');
create type public.import_row_status as enum ('valid', 'invalid', 'duplicate', 'imported');

-- ---------------------------------------------------------------------------
-- Perfis e usuários autorizados
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (email = lower(email)),
  full_name text not null default '',
  role public.app_role not null default 'member',
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_idx on public.profiles (email);

create table public.authorized_emails (
  email text primary key check (email = lower(email)),
  full_name text not null default '',
  role public.app_role not null default 'member',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Clientes e NHBs
-- ---------------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text not null,
  uf char(2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name_normalized)
);
create index clients_name_trgm_idx on public.clients using gin (name_normalized gin_trgm_ops);

create table public.nhbs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index nhbs_code_trgm_idx on public.nhbs using gin (code gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Cobranças
-- ---------------------------------------------------------------------------
create table public.charges (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete set null,
  client_name text,
  nf_text text not null,
  nhb_text text not null default '',
  type public.charge_type not null,
  ticket_text text not null default '',
  total_cents bigint not null check (total_cents >= 0),
  status public.charge_status not null default 'falta_cobrar',
  issued boolean not null default false,
  issued_at timestamptz,
  icms_basis_points integer not null default 1200 check (icms_basis_points >= 0),
  icms_cents bigint not null default 0,
  total_with_icms_cents bigint not null default 0,
  collection_message text not null default '',
  issuance_messages text not null default '',
  issuance_with_value_messages text not null default '',
  storage_days integer,
  vehicle text,
  legacy_sheet text,
  legacy_row integer,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index charges_created_idx on public.charges (created_at desc);
create index charges_status_idx on public.charges (status);
create index charges_type_idx on public.charges (type);
create index charges_issued_idx on public.charges (issued);
create index charges_nf_trgm_idx on public.charges using gin (nf_text gin_trgm_ops);
create index charges_client_trgm_idx on public.charges using gin (client_name gin_trgm_ops);
create index charges_nhb_trgm_idx on public.charges using gin (nhb_text gin_trgm_ops);

create table public.charge_nhbs (
  id uuid primary key default gen_random_uuid(),
  charge_id uuid not null references public.charges (id) on delete cascade,
  position integer not null check (position >= 0),
  nhb_code text not null,
  ticket_text text,
  color_legacy text,
  allocated_cents bigint not null default 0 check (allocated_cents >= 0),
  message_k text not null default '',
  message_l text not null default '',
  unique (charge_id, position)
);
create index charge_nhbs_charge_idx on public.charge_nhbs (charge_id);
create index charge_nhbs_code_trgm_idx on public.charge_nhbs using gin (nhb_code gin_trgm_ops);

create table public.charge_events (
  id bigserial primary key,
  charge_id uuid not null references public.charges (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index charge_events_charge_idx on public.charge_events (charge_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Documentos e NFDs
-- ---------------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  drive_file_id text not null unique,
  drive_folder_id text,
  name text not null,
  mime_type text not null default 'application/pdf',
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  checksum text,
  category public.document_category not null default 'nfd',
  folder_kind text not null default 'entrada',
  drive_created_at timestamptz,
  drive_modified_at timestamptz,
  web_view_link text,
  related_charge_id uuid references public.charges (id) on delete set null,
  status text not null default 'novo',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_name_trgm_idx on public.documents using gin (name gin_trgm_ops);
create index documents_category_idx on public.documents (category, created_at desc);
create index documents_status_idx on public.documents (status);

create table public.nfds (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null unique references public.documents (id) on delete cascade,
  segment public.nfd_segment not null,
  normalized_nfd text,
  nfd_number text,
  issue_date date,
  value_cents bigint check (value_cents is null or value_cents >= 0),
  client_id uuid references public.clients (id) on delete set null,
  client_name text,
  uf char(2),
  nfo_number text,
  occurrence text,
  status public.nfd_status not null default 'aguardando',
  duplicate_of uuid references public.nfds (id) on delete set null,
  extraction_source text,
  raw_text text,
  review_notes text,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index nfds_segment_number_idx on public.nfds (segment, normalized_nfd);
create index nfds_status_idx on public.nfds (status);
create index nfds_issue_date_idx on public.nfds (issue_date desc);
create index nfds_client_trgm_idx on public.nfds using gin (client_name gin_trgm_ops);
create unique index nfds_active_number_per_segment
  on public.nfds (segment, normalized_nfd)
  where normalized_nfd is not null and normalized_nfd <> '' and status <> 'duplicado';

create table public.nfd_processing_events (
  id bigserial primary key,
  nfd_id uuid not null references public.nfds (id) on delete cascade,
  job_id uuid,
  status text not null,
  message text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index nfd_events_nfd_idx on public.nfd_processing_events (nfd_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Fila de processamento
-- ---------------------------------------------------------------------------
create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  dedupe_key text,
  status public.job_status not null default 'pending',
  payload jsonb not null default '{}'::jsonb,
  priority integer not null default 0,
  attempts integer not null default 0,
  max_attempts integer not null default 3 check (max_attempts > 0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index processing_jobs_queue_idx on public.processing_jobs (status, available_at, priority desc);
create unique index processing_jobs_active_dedupe
  on public.processing_jobs (dedupe_key)
  where dedupe_key is not null and status in ('pending', 'running');

-- ---------------------------------------------------------------------------
-- E-mails de B.O. (siglas e destinatários)
-- ---------------------------------------------------------------------------
create table public.bo_siglas (
  id uuid primary key default gen_random_uuid(),
  sigla text not null unique,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bo_recipients (
  id uuid primary key default gen_random_uuid(),
  sigla_id uuid not null references public.bo_siglas (id) on delete cascade,
  email text not null,
  name text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sigla_id, email)
);
create index bo_recipients_sigla_idx on public.bo_recipients (sigla_id);

-- ---------------------------------------------------------------------------
-- Importações
-- ---------------------------------------------------------------------------
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  drive_file_id text,
  mime_type text,
  kind text not null default 'charges',
  status public.import_status not null default 'preview',
  total_rows integer not null default 0,
  valid_rows integer not null default 0,
  invalid_rows integer not null default 0,
  imported_rows integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.import_rows (
  id bigserial primary key,
  batch_id uuid not null references public.import_batches (id) on delete cascade,
  row_number integer not null,
  raw jsonb not null default '{}'::jsonb,
  mapped jsonb not null default '{}'::jsonb,
  status public.import_row_status not null default 'valid',
  errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (batch_id, row_number)
);
create index import_rows_batch_idx on public.import_rows (batch_id);

-- ---------------------------------------------------------------------------
-- Configurações e logs
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.activity_logs (
  id bigserial primary key,
  user_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_created_idx on public.activity_logs (created_at desc);
create index activity_logs_entity_idx on public.activity_logs (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'clients', 'nhbs', 'charges', 'documents', 'nfds',
    'processing_jobs', 'bo_siglas', 'bo_recipients'
  ]
  loop
    execute format(
      'create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t, t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Dados iniciais de configuração (sem dados fictícios de negócio)
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('icms_basis_points', '1200'::jsonb),
  ('pallet_unit_cents', '4500'::jsonb),
  ('processing_batch_size', '5'::jsonb),
  ('nfd_auto_sync', 'false'::jsonb)
on conflict (key) do nothing;
