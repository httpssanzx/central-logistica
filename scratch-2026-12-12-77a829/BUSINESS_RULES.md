# Regras de negócio

Este documento consolida as regras dos scripts originais (`Markdown colado.md` e
`Texto colado (2).txt`) e como foram implementadas. A fonte executável é
`src/lib/core/*` (regras puras), coberta por testes em `tests/`.

## 1. Cobranças

### 1.1 Normalização de NHB

- Entrada aceita `NHB123`, `NHB 123`, `NHB-123`, `nhb 123`, com espaços extras.
- Saída canônica: `NHB <número>` com um único espaço.
- Comparações e buscas usam essa forma normalizada.

### 1.2 Identificação de NFs

- O campo "NF(s)" aceita múltiplos números separados por espaço, vírgula, ponto e vírgula,
  barra, `+` ou `|`.
- Quando há mais de uma NF, a mensagem usa `Rateado entre as NFs <texto original>`.
- Na emissão:
  - mais de um NHB → `Rateado entre as NFs <NFs>`;
  - um NHB e várias NFs → `Referente as nfs <NFs>`;
  - um NHB e uma NF → `Referente a NF <NF>`.

### 1.3 ICMS

- Padrão: **12%** (`1200` basis points), configurável em Configurações.
- Cálculo em centavos: `round(total_cents * basis / 10000)`.
- Valor com ICMS = total + ICMS arredondado.
- Texto: `+ 12% ICMS = R$ ...` (percentual formatado a partir da configuração).

### 1.4 Valores monetários

- Valores são armazenados em **centavos inteiros** (`bigint`), nunca `float`.
- Entrada em reais aceita `1.234,56`, `1234,56`, `1234.56`.
- Mensagens restauram o formato brasileiro `R$ 1.234,56`.
- O rateio entre NHBs usa:
  - `base = floor(total / qtd)`;
  - `sobra = total % qtd`;
  - cada NHB recebe `base`; os últimos `sobra` NHBs recebem +1 centavo.
- Uma verificação interna garante que a soma dos rateios é exatamente o total.

### 1.5 Tipos de cobrança

#### Paletização

```
Solicito reembolso de paletização. <txtNF>. <qtd> pallets x R$ 45,00 = <valor> + 12% ICMS = <valorComICMS>.
```

- `qtd = round(total_cents / pallet_unit_cents)`.
- Valor unitário padrão R$ 45,00, configurável.

#### Descarga

```
Solicito reembolso de descarga. <txtNF>. <valor> + 12% ICMS = <valorComICMS>.
```

#### Diária / estadia

- Se o ticket contém literalmente `>6h`, o tipo textual é **estadia**; caso contrário,
  **diária**.
- Veículo é inferido pelo valor total em reais:

| Diária | Veículo | Estadia (>6h) | Veículo |
|---|---|---|---|
| R$ 550 | 3/4 | R$ 900 | 3/4 |
| R$ 700 | Toco | R$ 1.200 | Toco |
| R$ 950 | Truck | R$ 1.600 | Truck |
| R$ 1.600 | Carreta | R$ 2.500 | Carreta |

```
Solicito <diária|estadia> de veículo <veículo>. <valor> + 12% ICMS = <valorComICMS>. <txtNF>
```

#### Pernoite

```
Solicito adicional noturno de 50% do valor do frete original, pois veículo ficou por mais de 2h
fora do horário comercial no local. <valor> + 12% ICMS = <valorComICMS>. <txtNF>
```

O percentual de 50% é texto da regra original; o valor cobrado é o valor informado no registro.

#### Armazenagem

```
Solicito ticket referente ao custo de armazenagem da <txtNF>, que permaneceu armazenada nas
dependências do depósito no período de <ticket>[, totalizando N dias]. Valor total do custo:
<valor> + 12% ICMS = <valorComICMS>.
```

- Dias calculados a partir do intervalo `DD/MM a DD/MM` (aceita `até`, `-`, e opcionalmente ano).
- O ano base é o atual; se o mês final for menor que o inicial, considera virada de ano.
- Resultado negativo ou intervalo inválido → sem totalização (não inventa dias).

### 1.6 Status e emissão

- `falta_cobrar`: gera somente a mensagem de cobrança (coluna J).
- `aprovado`: gera cobrança + mensagens de emissão por NHB (colunas K e L).
- `cancelado`: não gera mensagens novas.
- `issued` (emitida) é um campo separado do status. O sistema **mantém** as mensagens já
  geradas após a emissão (diferente do script original, que limpava K/L). Isso preserva o
  histórico e permite reemitir o PDF; o desvio é intencional e documentado.
- A aprovação de uma cobrança exige ao menos um NHB (o script original também dependia disso
  para gerar K/L).

### 1.7 Associação NHB ↔ ticket

O script original usava **cores de rich text** para casar NHB e ticket. Isso foi substituído por
dados explícitos:

- Cada NHB tem seu próprio `ticket_text`.
- Se o ticket do NHB estiver vazio, tenta o ticket global dividido por separadores
  `|`, `;`, `+` ou quebra de linha, na mesma posição do NHB.
- Se ainda vazio, usa o ticket global inteiro.

### 1.8 Mensagens K e L

Para cada NHB:

```
<NHB>
Ticket <tipo> <ticket do NHB>. <textoReferenteAsNFs>
```

```
<NHB> - R$ <valor rateado>
Ticket <tipo> <ticket do NHB>. <textoReferenteAsNFs>
```

As mensagens são unidas por `\n\n---\n\n`, formato compatível com o PDF da coluna L.

### 1.9 PDF

- PDF individual da cobrança e PDF consolidado das emissões aprovadas.
- Gerado no servidor com `pdf-lib`; o navegador apenas baixa o arquivo.

## 2. NFDs

### 2.1 Grupos (abas)

O script escolhia a aba pelo nome do arquivo:

- contém `bettanin` ou `superpro` → Bettanin/Superpro;
- contém `sanremo` ou `ordene` → Sanremo/Ordene;
- caso contrário → arquivo ignorado e mantido na pasta de entrada.

No sistema, o grupo é armazenado em `nfds.segment`. Arquivos sem grupo são registrados como
documento `nao_classificado` e aparecem no log; não são processados.

### 2.2 Extração do PDF

Ordem de extração do texto:

1. `pdf-parse` local (PDFs com texto).
2. Conversão do PDF em Google Docs via Drive API **sem OCR**.
3. Conversão via Drive API **com OCR** (PDFs digitalizados).
4. Se ainda faltar texto, a NFD vai para **revisão manual** — nenhum dado é inventado.

Campos:

| Campo | Regra |
|---|---|
| NFD | `Nº 0*<dígitos>`; remove pontos e zeros à esquerda |
| Data | `DATA DA EMISSÃO`; fallback antes de `HORA DE SAÍDA`; fallback após protocolo |
| Valor | bloco `VALOR TOTAL DA NOTA`; fallback `TOTAL DOS PRODUTOS E TOTAL DA NOTA`; primeiro valor > 0 |
| Cliente | `IDENTIFICAÇÃO DO EMITENTE`; fallbacks do layout DANFE; remove endereço |
| UF | bloco do emitente; valida contra as 27 UFs |
| NFO | `NFe Ref. ... número` ou `Ref. NF:`; remove zeros à esquerda |
| Ocorrência | `Motivo:`; fallback `INFORMAÇÕES COMPLEMENTARES` (ignora "Impresso pelo Sistema") |

### 2.3 Duplicidade e normalização

- Número da NFD é normalizado removendo pontos e zeros à esquerda.
- A unicidade é por `(segmento, número normalizado)` entre registros não duplicados.
- Ao encontrar duplicata, a nova NFD fica com status `duplicado` e `duplicate_of`.
- O PDF é movido para a pasta de processados nos dois casos.
- A constraint do banco protege contra corrida entre workers.

### 2.4 Status

`aguardando → processando → processado` ou `revisao` / `falhou` / `duplicado`.

- Falhas de rede/Drive são tentadas novamente até 3 vezes com backoff.
- Falha definitiva → `falhou`; o usuário pode reprocessar sem duplicar o registro.
- Texto insuficiente → `revisao` com o motivo; o arquivo é preservado.
- Revisão manual permite corrigir todos os campos e marcar como processado.

## 3. E-mails de B.O.

- Sigla é normalizada: `trim`, maiúsculas, espaços internos colapsados.
- E-mails são normalizados para minúsculas e validados por expressão simples.
- Uma sigla pode ter vários destinatários; a mesma combinação sigla+e-mail é única.
- Sigla desconhecida **não gera destinatários inventados**; a interface informa e oferece
  cadastro.
- Consulta por sigla retorna apenas destinatários ativos (da sigla e do contato).
- Normalizador remove duplicados e lista inválidos.

## 4. Importação

- Formatos: CSV, XLSX e XLS (até 10 MB, 1.000 linhas por lote).
- Detecta a linha de cabeçalho entre as primeiras linhas e sugere o mapeamento.
- Colunas obrigatórias: NF, valor, tipo e ticket.
- Tipos aceitos em português (com/sem acento) e pelos códigos internos.
- Status vazio assume `falta_cobrar`; se "emitido" for verdadeiro, assume `aprovado`.
- Valores são convertidos para centavos com a mesma rotina do restante do sistema.
- Duplicidade: mesma combinação `NF + tipo + valor` (no arquivo ou já existente no banco).
- Registros inválidos/duplicados não são descartados silenciosamente: ficam em `import_rows`
  com o motivo e aparecem no relatório final.
- O arquivo original é enviado ao Drive quando `DRIVE_FOLDER_IMPORTACOES_ID` está configurado;
  caso contrário, o sistema avisa que só os dados foram importados.

## 5. Decisões, desvios e pontos de atenção

| Tema | Script original | Sistema | Motivo |
|---|---|---|---|
| Associação NHB/ticket | cor da célula | campo explícito por NHB | cor não é regra de negócio confiável |
| Mensagens após emitir | colunas K/L limpas | mensagens preservadas | histórico e reemissão de PDF |
| Status "emitida" | texto na coluna G | `issued` + `issued_at` | consultas e relatórios |
| Valores | floats da planilha | centavos inteiros | precisão e rateio |
| Fila | gatilho de 1 min movendo 2 PDFs | tabela + worker real | Netlify não sustenta processamento longo |
| Grupos | abas da planilha | `nfds.segment` | banco relacional |
| OCR | Apps Script + Drive | serviço com retry e status | observabilidade |
| Duplicidade | Set em memória por execução | índice único no banco | concorrência segura |

### Dúvidas que merecem validação com o usuário

1. **Cliente da NFD**: o extrator segue os layouts do código original. PDFs de outros emissores
   devem ser conferidos na revisão manual.
2. **Pernoite**: o texto diz "50% do frete", mas o sistema cobra o valor informado na planilha.
   Se o valor precisar ser calculado como 50% de outro campo, falta essa base no documento.
3. **Armazenagem sem ano**: assume o ano corrente e virada de ano quando o mês final é menor.
4. **Sincronização do Drive**: arquivos sem `bettanin/superpro/sanremo/ordene` no nome não são
   processados; são apenas registrados como não classificados.
