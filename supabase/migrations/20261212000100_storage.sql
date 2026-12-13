-- Migration: Migração do armazenamento de PDFs para Supabase Storage
-- Aplicar APÓS a migration inicial (20261211000100_init.sql)
-- e a migration de auth/RLS/fila (20261211000200_auth_rls_queue.sql)

-- 1. Adiciona coluna storage_path na tabela documents
alter table public.documents
  add column if not exists storage_path text;

-- 2. Cria o bucket privado "pdfs" (idempotente)
insert into storage.buckets (id, name, public)
values ('pdfs', 'pdfs', false)
on conflict (id) do nothing;

-- 3. Preenche storage_path para documentos existentes sem caminho
update public.documents
set storage_path = 'entrada/' || id || '-' || regexp_replace(name, '[^a-zA-Z0-9_.\-]', '_', 'g')
where storage_path is null;

-- 4. Comentário documentando a coluna
comment on column public.documents.storage_path is 'Caminho do arquivo no bucket Supabase Storage "pdfs" (ex: entrada/12345-abc.pdf)';

-- Notas de segurança:
-- O bucket é PRIVATE. O acesso é feito exclusivamente pelo servidor usando a
-- service role key (createAdminClient). Nenhuma política pública de storage é
-- necessária porque as rotas /api/storage/* validam a sessão do usuário antes
-- de tocar no bucket.
