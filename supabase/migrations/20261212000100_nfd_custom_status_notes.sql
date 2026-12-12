-- =============================================================================
-- Campos customizados de NFDs: status adicional e observações
-- =============================================================================

alter table public.nfds
  add column if not exists custom_status text,
  add column if not exists notes text;
