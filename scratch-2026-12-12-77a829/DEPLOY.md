# Deploy

## 1. Preparação

Checklist antes de publicar:

- [ ] `npm test` passa (39 testes).
- [ ] `npm run typecheck` passa.
- [ ] `npm run build` passa localmente.
- [ ] Migrations aplicadas no Supabase de produção.
- [ ] Primeiro administrador criado e login testado.
- [ ] Pastas do Drive compartilhadas com a service account.
- [ ] Variáveis de ambiente definidas no Netlify.
- [ ] Background Functions publicadas e agendadas.

## 2. Supabase de produção

1. Crie o projeto e aplique as duas migrations em ordem (SQL Editor ou CLI).
2. Em **Authentication → URL Configuration**, configure:
   - Site URL: `https://SEU-SITE.netlify.app`
   - Redirect URLs: `https://SEU-SITE.netlify.app/**`
3. **Authentication → Providers → Email**: mantenha e-mail/senha habilitado. Para uso interno,
   considere desabilitar **Allow new users to sign up** e criar contas pelo painel/Configurações.
4. Crie o primeiro admin conforme o README.
5. Guarde `Project URL`, `anon key` e `service_role key` (Settings → API).

> A `service_role key` ignora RLS. Use somente no Netlify (variável de servidor), nunca no
> cliente e nunca em repositório.

## 3. Netlify

### 3.1 Importar o projeto

1. Suba o repositório para GitHub/GitLab.
2. Netlify → **Add new site → Import an existing project**.
3. O `netlify.toml` já define:
   - build: `npm run build`
   - publish: `.next`
   - Node 22
   - plugin `@netlify/plugin-nextjs`
   - diretório `netlify/functions` e os agendamentos.

### 3.2 Variáveis de ambiente

Em **Site configuration → Environment variables**, defina:

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
GOOGLE_SERVICE_ACCOUNT_JSON   (ou EMAIL + PRIVATE_KEY)
DRIVE_FOLDER_ENTRADA_ID
DRIVE_FOLDER_PROCESSADOS_ID
DRIVE_FOLDER_TEMP_ID
DRIVE_FOLDER_IMPORTACOES_ID
WORKER_SECRET                 (recomendado)
```

Marque as chaves privadas apenas para o escopo de Functions/Runtime (não "build" público).
As `NEXT_PUBLIC_*` são embutidas no bundle do navegador — não coloque segredos nelas.

### 3.3 Background Functions

Após o deploy, confira em **Functions**:

- `nfd-worker-background` — cron `*/1 * * * *`;
- `nfd-sync-background` — cron `*/5 * * * *`.

As funções podem ser testadas manualmente pelo painel. Elas usam as variáveis de ambiente do
site e a service role para a fila.

### 3.4 Limites importantes do Netlify

| Item | Limite |
|---|---|
| Background Function | até 15 minutos |
| Função síncrona (rotas Next) | ~10s (configurável limitado) |
| Agendamento mínimo | 1 minuto |

Por isso:

- o OCR/processamento pesado roda na Background Function ou worker externo;
- o botão **Processar fila** executa apenas um lote curto e pode ser limitado pelo timeout da
  plataforma. O restante é consumido pelo agendamento;
- o parâmetro de tempo do endpoint é reduzido automaticamente em ambiente Netlify
  (`NETLIFY=true`).

### 3.5 Worker externo (opcional, mais robusto)

Em Render/Railway/Fly.io/VPS:

```powershell
npm ci
npm run worker
```

Configure as mesmas variáveis. Esse processo:

- sincroniza o Drive a cada 5 min quando `nfd_auto_sync` está ativo;
- processa a fila em loop;
- não precisa de porta HTTP.

Se usar worker externo, as Background Functions podem ser desativadas removendo os blocos
`[functions."..."]` do `netlify.toml`.

## 4. Primeiro deploy

1. Deploy.
2. Abra o site: deve redirecionar para `/login`.
3. Entre com o admin.
4. Configurações → Integrações → **Testar conexão** no Drive.
5. Coloque um PDF de teste na pasta de entrada.
6. NFDs → **Sincronizar Drive** → **Processar fila** (ou aguarde o agendamento).
7. Confirme: documento na lista, status processado/revisão, PDF abre e baixa.
8. Crie uma cobrança de teste, confira mensagens e PDF, marque como emitida.

## 5. Diagnóstico pós-deploy

### Logs

```powershell
npx netlify functions:list
npx netlify logs:function nfd-worker-background
```

### Endpoint de saúde

```powershell
curl https://SEU-SITE/api/health
```

Retorna se Supabase, Drive e `WORKER_SECRET` estão configurados (sem expor valores).

### Fila no banco

```sql
select status, count(*) from public.processing_jobs group by status;
select id, status, attempts, last_error
from public.processing_jobs order by created_at desc limit 10;
```

## 6. Atualizações

- Mudou schema? Crie nova migration em `supabase/migrations` e aplique antes do deploy do código.
- Novas variáveis? Atualize o Netlify e o `.env.example`.
- Faça deploy pelo Git; o build roda testes? Recomenda-se habilitar CI com `npm test` e
  `npm run typecheck`.

## 7. Backup e recuperação

- Supabase: backups automáticos conforme o plano; exporte periodicamente `charges`,
  `charge_nhbs`, `nfds` e `documents`.
- Drive: os PDFs originais permanecem nas pastas; mantenha o compartilhamento com a service
  account.
- Se um deploy quebrar, use **Deploys → Rollback** no Netlify.
- Se a fila travar: jobs `running` com `locked_at` antigo são reivindicáveis após 10 minutos pelo
  próximo ciclo; também é possível reenfileirar pela tela de Configurações.

## 8. Checklist de segurança de produção

- [ ] RLS habilitada em todas as tabelas.
- [ ] Signup público desabilitado (se desejado).
- [ ] Service role somente no servidor.
- [ ] Pastas do Drive não públicas.
- [ ] `WORKER_SECRET` forte e rotacionado.
- [ ] HTTPS (Netlify) e cookies seguros (Supabase).
- [ ] Usuários inativos sem acesso.
- [ ] Logs revisados semanalmente.
