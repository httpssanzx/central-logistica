-- =============================================================================
-- Seed de configuração — sem dados fictícios de negócio.
-- =============================================================================

insert into public.app_settings (key, value) values
  ('icms_basis_points', '1200'::jsonb),
  ('pallet_unit_cents', '4500'::jsonb),
  ('processing_batch_size', '5'::jsonb),
  ('nfd_auto_sync', 'false'::jsonb)
on conflict (key) do nothing;

-- Para liberar o primeiro acesso, cadastre o e-mail do administrador e crie o
-- usuário no Supabase (ou use Configurações > Usuários após o primeiro login):
--
-- insert into public.authorized_emails (email, full_name, role)
-- values ('voce@empresa.com.br', 'Seu Nome', 'admin')
-- on conflict (email) do update set role = 'admin';
