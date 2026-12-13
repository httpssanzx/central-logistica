# Passo a passo — deixar o site 100% funcional

## 1. Google Drive — configurar pastas (metodo automatico)

Service accounts nao podem acessar pastas pessoais do Google Drive (o Google bloqueia o
compartilhamento). O site resolve isso automaticamente.

### 1.1 Configurar via aplicacao (recomendado)

1. Abra o site e faca login
2. Va em **Configuracoes** > aba **Integracoes**
3. Clique em **Testar conexao** no card Google Drive
4. Se as pastas nao forem acessiveis, um botao **Criar pastas automaticamente no Drive**
   aparecera
5. Clique no botao — a aplicacao cria duas pastas na conta do Drive da service account
   e compartilha com voce
6. Copie os IDs que aparecem no toast:
   - `DRIVE_FOLDER_ENTRADA_ID` — ID da pasta entrada
   - `DRIVE_FOLDER_PROCESSADOS_ID` — ID da pasta processados
7. Cole essas variaveis no Netlify (Site dashboard > Settings > Environment variables)
8. Salve e espere o deploy (~1 min)

### 1.2 Metodo manual (Shared Drive)

Se o metodo automatico falhar, voce pode criar uma Shared Drive manualmente:

1. Abra https://drive.google.com/drive/shared-drives
2. Clique em **+ Novo** > **Shared drive**
3. Nomeie (ex: "Central Logistica")
4. Clique em **Criar**
5. Dentro da Shared Drive, crie as pastas: **entrada** e **processados**
6. Na Shared Drive, clique no nome > **Gerenciar membros**
7. Adicione `drive-worker@central-logistica.iam.gserviceaccount.com` como **Gerenciador**
8. Pegue os IDs das pastas (na URL: `drive/folders/0Xxx...`)
9. Cole nos env vars do Netlify

No `.env.local` (maquina local) e no Netlify, atualize com os IDs das pastas
da Shared Drive:

```env
DRIVE_FOLDER_ENTRADA_ID=0XxxXxXxXxXxXxXx
DRIVE_FOLDER_PROCESSADOS_ID=0XyYyYyYyYyYyYyYy
DRIVE_FOLDER_TEMP_ID=0ZzzZzZzZzZzZzZz        # opcional
DRIVE_FOLDER_IMPORTACOES_ID=0WwWwWwWwWwWwWw  # opcional
```

---

## 2. Netlify — tornar o site publico

1. Acesse https://app.netlify.com/sites/central-logistica-c5u0/account/access-control
2. Desative o toggle **Password protection**
3. Salve

---

## 2. Netlify — variaveis de ambiente obrigatorias

As unicas variaveis que voce precisa adicionar manualmente sao as do Supabase e Drive:

1. Acesse https://app.netlify.com/sites/central-logistica-c5u0/settings/env
2. Clique em **Add a variable** para cada uma (pegue os valores do `.env.local`):

| Variavel | Valor |
|----------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | Veja no `.env.local` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Veja no `.env.local` |
| `SUPABASE_SERVICE_ROLE_KEY` | Veja no `.env.local` |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Veja no `.env.local` |
| `DRIVE_FOLDER_ENTRADA_ID` | ID da pasta entrada (criada pelo botao automatico) |
| `DRIVE_FOLDER_PROCESSADOS_ID` | ID da pasta processados (criada pelo botao automatico) |
| `WORKER_SECRET` | (opcional) secreto para acionar o worker externamente |

3. Clique em **Save** e espere o deploy (~1 min)

---

## 3. Configurar pastas do Drive

Depois que o site estiver online:

1. Va em **Configuracoes** > aba **Integracoes**
2. Clique em **Testar conexao** no card Google Drive
3. Se aparecer "Sem acesso" nas pastas, clique em **Criar pastas automaticamente no Drive**
4. O sistema cria duas pastas na conta da service account e compartilha com voce
5. Copie os IDs das pastas para as variaveis de ambiente do Netlify

---

## 4. Testar

1. Abra o site
2. Va em **NFDs** > **Enviar PDF** → teste o upload de um PDF
3. Va em **NFDs** > **Sincronizar Drive** → confira se os PDFs da pasta aparecem
4. Clique em **Processar fila** → o OCR/transcricao deve rodar
5. Va em **Configuracoes** > **Diagnostico do Drive** para verificar acesso

Se algo der errado:
- Logs: Netlify > Site dashboard > Functions > logs
- Diagnostico: Configuracoes > Diagnostico do Drive (na aplicacao)

---

## Backup dos dados

- **Banco**: Supabase (backup automatico diario)
- **Codigo**: https://github.com/httpssanzx/central-logistica
- **Para recuperar**: reconecte o repositorio no Netlify + adicione as variaveis de ambiente

---

## Nota sobre Shared Drives

Arquivos em Shared Drives nao tem "cota de armazenamento" individual — a cota e
compartilhada entre todos os membros. Por isso a service account nao tem o erro
"storage quota" ao usar Shared Drives.
