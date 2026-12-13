# Passo a passo — deixar o site 100% funcional

## 1. Google Drive — criar Shared Drive e configurar service account

Service accounts nao podem acessar pastas pessoais do Drive (o Google bloqueia).
A solucao e usar uma Shared Drive.

### 1.1 Criar a Shared Drive

1. Abra https://drive.google.com/drive/shared-drives no navegador
2. Clique em **+ Novo** → **Mais** → **Shared drive**
3. Nomeie (ex: "Central Logistica")
4. Em **Permissions** (Organizacao), escolha **Restricted** se for Google Workspace,
   ou deixe **Managers** para contas pessoais
5. Clique em **Criar**

### 1.2 Criar pastas dentro da Shared Drive

Dentro da Shared Drive criada, crie estas pastas:
- **entrada** — onde os PDFs chegam
- **processados** — onde os PDFs vao apos processados
- **temp** (opcional) — usada pelo OCR
- **importacoes** (opcional) — usada pelos imports CSV/XLSX

Anote o ID de cada pasta (esta na URL quando voce abre a pasta):
`https://drive.google.com/drive/folders/`**`0XxxXxXxXxXxXxXx`**

> Exemplo de ID: `0Bz3R4_t5XxXxXxXxXxXxXxXxXxXx`

### 1.3 Adicionar a service account como Gerenciador

1. Na Shared Drive, clique no nome dela no topo → **Gerenciar membros**
2. Clique em **Adicionar pessoas e grupos**
3. Cole o e-mail da service account:
   ```
   drive-worker@central-logistica.iam.gserviceaccount.com
   ```
4. Altere a funcao para **Gerenciador** (Manager)
5. Clique em **Enviar**

> Se aparecer "essa pessoa nao tem uma Conta do Google", significa que seu dominio
> Google Workspace bloqueia contas externas. Nesse caso:
> - Vá em Admin Console > Seguranca > Controle de acesso > API do Google Drive
> - Habilite o acesso a APIs de contas externas OU use uma conta Google pessoal
> - Ou: peça para o admin do Workspace adicionar a service account no Google Cloud
>   como usuario externo permitido

### 1.4 Atualizar variaveis de ambiente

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

## 3. Netlify — variaveis de ambiente

Se o site nao carregar direito, adicione as variaveis:

1. Acesse https://app.netlify.com/sites/central-logistica-c5u0/settings/env
2. Clique em **Add a variable** para cada uma (pegue os valores do `.env.local`):

| Variavel | Valor |
|----------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | Veja no `.env.local` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Veja no `.env.local` |
| `SUPABASE_SERVICE_ROLE_KEY` | Veja no `.env.local` |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Veja no `.env.local` |
| `DRIVE_FOLDER_ENTRADA_ID` | ID da pasta entrada na Shared Drive |
| `DRIVE_FOLDER_PROCESSADOS_ID` | ID da pasta processados na Shared Drive |
| `DRIVE_FOLDER_TEMP_ID` | ID da pasta temp (opcional) |
| `DRIVE_FOLDER_IMPORTACOES_ID` | ID da pasta importacoes (opcional) |

3. Clique em **Save** e espere o deploy (~1 min)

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
