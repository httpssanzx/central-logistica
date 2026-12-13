-- Migration: Adiciona coluna storage_path e cria bucket Supabase Storage
-- Aplicar APÓS a migration inicial (20261211000100_init.sql)

-- 1. Adiciona coluna storage_path na tabela documents
alter table public.documents
  add column if not exists storage_path text;

-- 2. Atualiza documentos existentes para ter um storage_path único
update public.documents
set storage_path = 'entrada/' || id || '-' || regexp_replace(name, '[^a-zA-Z0-9_.\-]', '_', 'g')
where storage_path is null;

-- 3. Cria bucket 'pdfs' se não existir (storage é gerenciado pelo Supabase Dashboard)
-- Para criar manualmente: Supabase Dashboard → Storage → New bucket → nome: "pdfs"
-- Marcar como Public se quiser acesso direto por URL (não recomendado para dados sensíveis)
-- Privado é o padrão — usamos createSignedUrl para downloads autenticados.

-- 4. Comentário
comment on column public.documents.storage_path is 'Caminho do arquivo no bucket Supabase Storage "pdfs" (ex: entrada/12345-abc.pdf)';
