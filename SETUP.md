# Passo a passo — deixar o site 100% funcional

## 1. Google Drive — compartilhar pasta com a service account

O upload e a sincronização dependem disso.

1. Abra o Google Drive no seu navegador (logado com sua conta)
2. Entre na pasta onde os PDFs chegam (pasta de entrada)
3. Clique com o botão direito na pasta → **Compartilhar**
4. No campo "Adicionar pessoas e grupos", cole:
   ```
   drive-worker@central-logistica.iam.gserviceaccount.com
   ```
5. Mude a permissão para **Editor**
6. Clique em **Enviar**

Faça o mesmo com a pasta de processados, se já existir.

> Alternativa: crie uma Shared Drive, adicione a service account como membro (Gerenciador), e use o ID dessa Shared Drive.

---

## 2. Netlify — tornar o site público

1. Acesse https://app.netlify.com/sites/central-logistica-c5u0/account/access-control
2. Desative o toggle **Password protection**
3. Salve

---

## 3. Netlify — variáveis de ambiente

Se o site não carregar direito (erro de Supabase ou Drive), adicione as variáveis:

1. Acesse https://app.netlify.com/sites/central-logistica-c5u0/settings/env
2. Clique em **Add a variable** para cada uma:

| Variavel | Valor |
|----------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | Veja no `.env.local` da maquina |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Veja no `.env.local` |
| `SUPABASE_SERVICE_ROLE_KEY` | Veja no `.env.local` |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Veja no `.env.local` |
| `DRIVE_FOLDER_ENTRADA_ID` | Veja no `.env.local` |
| `DRIVE_FOLDER_PROCESSADOS_ID` | Veja no `.env.local` |

3. Clique em **Save** e espere o deploy automático (~1 min)

---

## 4. Testar

1. Abra o site
2. Va em **NFDs** > **Enviar PDF** → teste o upload
3. Va em **NFDs** > **Sincronizar Drive** → confira se os PDFs da pasta aparecem
4. Clique em **Processar fila** → o OCR/transcricao deve rodar

Se algo der errado, os logs estao no Netlify (Site dashboard > Functions > logs).

---

## Backup dos dados

- Banco: Supabase (backup automatico diario)
- Codigo: https://github.com/httpssanzx/central-logistica
- Para recuperar: reconecte o repositorio no Netlify + adicione as variaveis de ambiente
