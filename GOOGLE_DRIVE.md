# Google Drive

Os PDFs **permanecem no Google Drive**. O sistema guarda apenas metadados e IDs no Supabase e
entrega os arquivos por uma rota autenticada. A integração usa uma **service account** (conta de
serviço), portanto não depende de login humano e nunca expõe credenciais ao navegador.

## 1. Criar a service account

1. Acesse https://console.cloud.google.com e selecione/crie um projeto.
2. **APIs & Services → Library** → habilite **Google Drive API**.
3. **IAM & Admin → Service Accounts → Create service account**.
   - Nome sugerido: `central-logistica-drive`.
4. Na service account, abra **Keys → Add key → Create new key → JSON**.
5. Guarde o arquivo JSON com cuidado (ele contém a chave privada).

A service account terá um e-mail parecido com:

```
central-logistica-drive@seu-projeto.iam.gserviceaccount.com
```

## 2. Criar e compartilhar as pastas

Crie no Drive:

| Pasta | Variável | Uso | Obrigatória |
|---|---|---|---|
| Entrada NFDs | `DRIVE_FOLDER_ENTRADA_ID` | PDFs novos aguardando processamento | sim |
| Processados | `DRIVE_FOLDER_PROCESSADOS_ID` | PDFs já processados/duplicados | sim |
| Temp OCR | `DRIVE_FOLDER_TEMP_ID` | conversões temporárias | recomendada |
| Importações | `DRIVE_FOLDER_IMPORTACOES_ID` | cópia dos arquivos de importação | opcional |

Compartilhe **cada pasta** com o e-mail da service account como **Editor**. Sem isso, a API
retorna 404/403 e o diagnóstico em Configurações acusa "sem acesso".

O ID da pasta é o trecho final da URL:

```
https://drive.google.com/drive/folders/1T8clX0ETZvEmKzMUJeNopr4WuGHjQPVd
                                      ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
```

## 3. Configurar o ambiente

Escolha **uma** das formas de credencial:

### JSON em uma linha

```env
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"...","private_key":"-----BEGIN PRIVATE KEY-----\n...","client_email":"..."}
```

### JSON em base64 (recomendado em painéis que quebram linhas)

```powershell
$json = Get-Content .\service-account.json -Raw
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
```

Cole o resultado em `GOOGLE_SERVICE_ACCOUNT_JSON`.

### Campos separados

```env
GOOGLE_SERVICE_ACCOUNT_EMAIL=central-logistica-drive@seu-projeto.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"
```

O código converte `\n` literais em quebras de linha.

Além disso:

```env
DRIVE_FOLDER_ENTRADA_ID=...
DRIVE_FOLDER_PROCESSADOS_ID=...
DRIVE_FOLDER_TEMP_ID=...
DRIVE_FOLDER_IMPORTACOES_ID=...
```

## 4. Como o sistema usa o Drive

### Sincronização

`POST /api/drive/sync` (ou o agendamento de 5 min) lista os PDFs da pasta de entrada:

- registra `documents` (id do arquivo, nome, tamanho, datas, link);
- classifica pelo nome:
  - `bettanin` ou `superpro` → `bettanin_superpro`;
  - `sanremo` ou `ordene` → `sanremo_ordene`;
  - outros → documento `nao_classificado`, sem fila;
- cria `nfds` com status `aguardando`;
- enfileira `nfd.process` com dedupe `nfd:<id>`.

### Processamento

O worker:

1. baixa o PDF via API (`files.get?alt=media`);
2. extrai texto com `pdf-parse`;
3. se vazio, converte para Google Docs **sem OCR** e lê o texto;
4. se ainda vazio, converte **com OCR**;
5. apaga o documento temporário;
6. grava os campos e move o PDF para a pasta de processados (`files.update` de `parents`);
7. registra eventos e conclui o job.

Arquivos convertidos temporariamente usam preferencialmente `DRIVE_FOLDER_TEMP_ID`.

### Downloads

A rota `GET /api/drive/file/[fileId]`:

- exige sessão ativa;
- verifica se o `fileId` existe em `documents` (impede acesso a arquivos arbitrários);
- baixa via service account e devolve `inline` ou `attachment` (`?download=1`).

## 5. Permissões e cotas

- A service account precisa de acesso de **Editor** nas pastas e nas conversões (para criar/apagar
  o Doc temporário).
- A Drive API tem limites de requisições por minuto por projeto/usuário; o worker processa poucos
  arquivos por vez (padrão 5) e usa backoff em falhas.
- OCR consome cota e tempo; PDFs digitalizados podem levar dezenas de segundos.

## 6. Segurança

- Nunca use a chave JSON no front-end nem em `NEXT_PUBLIC_*`.
- Não torne as pastas públicas; compartilhe somente com a service account (e pessoas que já têm
  acesso pelo Drive).
- Rotacione a chave periodicamente no Google Cloud e atualize o ambiente.
- O sistema não armazena o conteúdo dos PDFs no banco; apenas o texto extraído (`raw_text`) para
  auditoria/revisão.

## 7. Diagnóstico

Em **Configurações → Integrações → Testar conexão**:

- valida a conta da service account (`about.get`);
- verifica acesso às pastas de entrada, processados, temp e importações;
- retorna erros por pasta.

Ou via API (admin):

```powershell
curl https://SEU-SITE/api/drive/diagnostics -H "Cookie: ..."
```

## 8. Problemas comuns

| Erro | Causa | Solução |
|---|---|---|
| `The user does not have sufficient permissions for this file` | pasta não compartilhada | compartilhe com a service account |
| `File not found` | ID errado ou pasta removida | confira as variáveis |
| `invalid_grant` | chave revogada/incorreta | gere nova chave JSON |
| OCR não roda | cota ou conversão falhou | veja logs do worker; tente reprocessar |
| PDF processado mas texto vazio | digitalização ruim | revisão manual |
| Download 404 | arquivo apagado do Drive | registro fica sem PDF; revise |
