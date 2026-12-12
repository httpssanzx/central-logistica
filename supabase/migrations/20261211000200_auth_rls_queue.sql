-- =============================================================================
-- Funções de autorização, criação automática de perfil, fila e RLS
-- Aplique depois da migration inicial.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Helpers de autorização
-- ---------------------------------------------------------------------------
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active = true
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active = true and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- Perfil criado automaticamente no signup
-- Só fica ativo se o e-mail estiver na lista de autorizados.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_authorized public.authorized_emails%rowtype;
  v_found boolean := false;
begin
  select * into v_authorized
  from public.authorized_emails
  where email = lower(new.email)
  limit 1;

  v_found := found;

  insert into public.profiles (id, email, full_name, role, is_active)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case when v_found then v_authorized.role else 'member'::public.app_role end,
    v_found
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Ao autorizar um e-mail que já possui conta, ativa o perfil existente.
create or replace function public.handle_authorized_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set is_active = true,
      role = new.role,
      full_name = coalesce(nullif(new.full_name, ''), full_name)
  where email = new.email;
  return new;
end;
$$;

drop trigger if exists on_authorized_email_created on public.authorized_emails;
create trigger on_authorized_email_created
  after insert or update on public.authorized_emails
  for each row execute function public.handle_authorized_email();

-- ---------------------------------------------------------------------------
-- Fila: claim atômico com SKIP LOCKED
-- ---------------------------------------------------------------------------
create or replace function public.claim_processing_jobs(p_worker text, p_limit integer default 5)
returns setof public.processing_jobs
language sql
security definer
set search_path = public
as $$
  with cte as (
    select id
    from public.processing_jobs
    where status = 'pending'
      and available_at <= now()
    order by priority desc, available_at asc
    for update skip locked
    limit least(greatest(coalesce(p_limit, 1), 1), 50)
  )
  update public.processing_jobs j
  set status = 'running',
      locked_at = now(),
      locked_by = p_worker,
      attempts = j.attempts + 1,
      updated_at = now()
  from cte
  where j.id = cte.id
  returning j.*;
$$;

-- Enfileiramento idempotente por dedupe_key.
create or replace function public.enqueue_job(
  p_type text,
  p_payload jsonb,
  p_dedupe_key text default null,
  p_priority integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_dedupe_key is not null then
    select id into v_id
    from public.processing_jobs
    where dedupe_key = p_dedupe_key
      and status in ('pending', 'running')
    limit 1;

    if v_id is not null then
      return v_id;
    end if;
  end if;

  insert into public.processing_jobs (type, payload, dedupe_key, priority)
  values (p_type, coalesce(p_payload, '{}'::jsonb), p_dedupe_key, coalesce(p_priority, 0))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.claim_processing_jobs(text, integer) from public, anon, authenticated;
revoke all on function public.enqueue_job(text, jsonb, text, integer) from public, anon, authenticated;
grant execute on function public.claim_processing_jobs(text, integer) to service_role;
grant execute on function public.enqueue_job(text, jsonb, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.authorized_emails enable row level security;
alter table public.clients enable row level security;
alter table public.nhbs enable row level security;
alter table public.charges enable row level security;
alter table public.charge_nhbs enable row level security;
alter table public.charge_events enable row level security;
alter table public.documents enable row level security;
alter table public.nfds enable row level security;
alter table public.nfd_processing_events enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.bo_siglas enable row level security;
alter table public.bo_recipients enable row level security;
alter table public.import_batches enable row level security;
alter table public.import_rows enable row level security;
alter table public.app_settings enable row level security;
alter table public.activity_logs enable row level security;

-- Perfis
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- E-mails autorizados (somente admin)
create policy "authorized_emails_admin_select" on public.authorized_emails
  for select to authenticated using (public.is_admin());
create policy "authorized_emails_admin_insert" on public.authorized_emails
  for insert to authenticated with check (public.is_admin());
create policy "authorized_emails_admin_update" on public.authorized_emails
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "authorized_emails_admin_delete" on public.authorized_emails
  for delete to authenticated using (public.is_admin());

-- Tabelas operacionais: leitura e escrita para usuários ativos
do $$
declare
  t text;
begin
  foreach t in array array[
    'clients', 'nhbs', 'charges', 'charge_nhbs', 'documents', 'nfds',
    'bo_siglas', 'bo_recipients', 'import_batches', 'import_rows'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_active_user())',
      t || '_select_active', t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.is_active_user())',
      t || '_insert_active', t
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.is_active_user()) with check (public.is_active_user())',
      t || '_update_active', t
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.is_active_user())',
      t || '_delete_active', t
    );
  end loop;
end;
$$;

-- Históricos: leitura e inserção para usuários ativos; sem update/delete.
create policy "charge_events_select_active" on public.charge_events
  for select to authenticated using (public.is_active_user());
create policy "charge_events_insert_active" on public.charge_events
  for insert to authenticated with check (public.is_active_user());

create policy "nfd_events_select_active" on public.nfd_processing_events
  for select to authenticated using (public.is_active_user());
create policy "nfd_events_insert_active" on public.nfd_processing_events
  for insert to authenticated with check (public.is_active_user());

-- Logs
create policy "activity_logs_select_active" on public.activity_logs
  for select to authenticated using (public.is_active_user());
create policy "activity_logs_insert_active" on public.activity_logs
  for insert to authenticated with check (public.is_active_user());

-- Configurações: leitura por usuários ativos, escrita por admin.
create policy "app_settings_select_active" on public.app_settings
  for select to authenticated using (public.is_active_user());
create policy "app_settings_insert_admin" on public.app_settings
  for insert to authenticated with check (public.is_admin());
create policy "app_settings_update_admin" on public.app_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Fila: somente leitura pela interface; escrita via service_role (APIs/worker).
create policy "processing_jobs_select_active" on public.processing_jobs
  for select to authenticated using (public.is_active_user());

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
