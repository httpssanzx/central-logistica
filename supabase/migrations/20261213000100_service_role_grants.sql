-- Corrige privilégios da service_role nas tabelas do schema public.
-- Sem isso, inserts/selects do servidor (upload de NFD, worker, admin) falham
-- com "permission denied for table ...". O papel authenticated não é afetado.

grant usage on schema public to service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;

alter default privileges in schema public
  grant usage, select on sequences to service_role;

alter default privileges in schema public
  grant execute on functions to service_role;
