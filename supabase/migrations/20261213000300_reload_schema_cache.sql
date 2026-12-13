-- Recarrega o schema cache do PostgREST para reconhecer colunas adicionadas
-- dinamicamente (ex: custom_status, notes em nfds; storage_path em documents).
-- Referência: https://supabase.com/docs/guides/database/postgres/roles-permissions

notify pgrst, 'reload schema';
