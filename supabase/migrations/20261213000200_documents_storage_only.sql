-- O armazenamento agora é o Supabase Storage; o identificador antigo do Drive
-- não é mais obrigatório. Uploads e sincronização gravam drive_file_id como
-- fallback, mas novos fluxos não dependem dele.

alter table public.documents
  alter column drive_file_id drop not null;
