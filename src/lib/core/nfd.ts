/**
 * Extração de dados de NFD (DANFE simplificada) — porte fiel dos regex do
 * Apps Script original, com pequenos fallbacks adicionais e validação.
 */

export type NfdGroup = "bettanin_superpro" | "sanremo_ordene";

export type NfdStatus =
  | "aguardando"
  | "processando"
  | "processado"
  | "revisao"
  | "falhou"
  | "duplicado";

export interface NfdExtractedData {
  nfd: string;
  issueDate: string;
  valueCents: number | null;
  client: string;
  uf: string;
  nfo: string;
  occurrence: string;
}

export interface NfdValidation {
  needsReview: boolean;
  missingFields: string[];
  issues: string[];
}

export const UFS_BR = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
  "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]);

export function buscarPadrao(texto: string, regex: RegExp): string {
  const match = texto.match(regex);
  if (!match) return "";
  for (let i = 1; i < match.length; i++) {
    if (match[i]) return match[i].trim();
  }
  return "";
}

/** Remove pontos e zeros à esquerda — regra original de duplicidade. */
export function normalizeNfdNumber(raw: string | null | undefined): string {
  if (!raw) return "";
  return String(raw).replace(/\./g, "").replace(/^0+/, "").trim();
}

/** Remove zeros à esquerda e não dígitos da NFO. */
export function normalizeNfoNumber(raw: string | null | undefined): string {
  if (!raw) return "";
  return String(raw).replace(/\D/g, "").replace(/^0+/, "");
}

/** Mesma regra de escolha de aba do script original, aplicada ao nome do arquivo. */
export function classifyNfdGroup(fileName: string): NfdGroup | null {
  const name = fileName.toLowerCase();
  if (name.includes("bettanin") || name.includes("superpro")) return "bettanin_superpro";
  if (name.includes("sanremo") || name.includes("ordene")) return "sanremo_ordene";
  return null;
}

export function nfdGroupLabel(group: NfdGroup | null | undefined): string {
  if (group === "bettanin_superpro") return "Bettanin/Superpro";
  if (group === "sanremo_ordene") return "Sanremo/Ordene";
  return "Sem classificação";
}

export function extractNfdNumber(texto: string): string {
  const primary = buscarPadrao(texto, /N[º°]\.?\s*0*([\d.]+)/i);
  if (primary) return normalizeNfdNumber(primary);

  const fallback = buscarPadrao(
    texto,
    /NFD[\s\-]*(?:N[º°]\.?\s*)?0*([\d.]+)/i,
  );
  return normalizeNfdNumber(fallback);
}

export function extractIssueDate(texto: string): string {
  const direta = buscarPadrao(
    texto,
    /DATA\s+(?:DA\s+|DE\s+)?EMISS[ÃA]O[\s\S]{0,60}?(\d{2}\/\d{2}\/\d{4})/i,
  );
  if (direta) return direta;

  const antesSaida = buscarPadrao(
    texto,
    /(\d{2}\/\d{2}\/\d{4})\s*[\r\n]+\s*(?:\d{2}\/\d{2}\/\d{4}\s*[\r\n]+\s*)?HORA\s+DE\s+SA[IÍ]DA/i,
  );
  if (antesSaida) return antesSaida;

  return buscarPadrao(
    texto,
    /PROTOCOLO DE AUTORIZA[ÇC][ÃA]O DE USO[\s\S]{0,120}?(\d{2}\/\d{2}\/\d{4})/i,
  );
}

export function extractNoteValueCents(texto: string): number | null {
  const blocks = [
    /VALOR\s+TOTAL\s+DA\s+NOTA([\s\S]{0,180})/i,
    /TOTAL\s+DOS\s+PRODUTOS\s+E\s+TOTAL\s+DA\s+NOTA([\s\S]{0,180})/i,
  ];

  for (const regex of blocks) {
    const bloco = buscarPadrao(texto, regex);
    if (!bloco) continue;
    const valores = bloco.match(/\b\d{1,3}(?:\.\d{3})*,\d{2}\b/g) ?? [];
    for (const valor of valores) {
      const cents = convertBrStringToCents(valor);
      if (cents !== null && cents > 0) return cents;
    }
  }

  const generico = buscarPadrao(
    texto,
    /(?:V\.?\s*TOTAL DA NOTA|VALOR TOTAL DA NOTA)\s*R?\$?\s*([\d.,]+)/i,
  );
  return convertBrStringToCents(generico);
}

export function extractClient(texto: string): string {
  let nome = buscarPadrao(
    texto,
    /IDENTIFICA[ÇC][ÃA]O DO EMITENTE[\s\S]*?\n([^\n]+)/i,
  );

  if (!nome) {
    nome = buscarPadrao(
      texto,
      /INDICADA\s+AO\s+LADO:\s*[\r\n]+(?:N[º°]\s*[\r\n]+)?(?:NF-E\s*[\r\n]+)?(?:\d+\s*[\r\n]+)?(?:S[ÉE]RIE\s*\d+\s*[\r\n]+)?([^\n]+)/i,
    );
  }

  if (!nome) {
    nome = buscarPadrao(
      texto,
      /RECEBI\(EMOS\)\s+DE[\s\S]{0,120}?[\r\n]+([^\n]+?)(?=[\r\n]+IDENTIFICA[ÇC][ÃA]O|[\r\n]+A\(S\)\s+MERCADORIA)/i,
    );
  }

  if (!nome) return "";

  nome = nome
    .replace(
      /\s+(?:RUA|AV\.?|AVENIDA|RODOVIA|ROD\.?|TRAVESSA|TV\.?|ALAMEDA|ESTRADA|EST\.?|PRA[ÇC]A)\b[\s\S]*$/i,
      "",
    )
    .replace(
      /\s+-\s+(?:RUA|AV\.?|AVENIDA|RODOVIA|ROD\.?|TRAVESSA|TV\.?|ALAMEDA|ESTRADA|EST\.?)\b[\s\S]*$/i,
      "",
    );

  return nome.trim().replace(/[\s\-–—,;]+$/, "");
}

export function extractUf(texto: string): string {
  const bloco = buscarPadrao(
    texto,
    /IDENTIFICA[ÇC][ÃA]O DO EMITENTE([\s\S]{0,350}?)(?:DANFE|NF-e|CHAVE DE ACESSO|NATUREZA DA OPERA[ÇC][ÃA]O)/i,
  );

  const areaBusca = bloco || texto.slice(0, 900);
  const candidatos = areaBusca.match(/\b[A-Z]{2}\b/g) ?? [];
  for (const uf of candidatos) {
    if (UFS_BR.has(uf)) return uf;
  }
  return "";
}

export function extractNfo(texto: string): string {
  const bruto = buscarPadrao(
    texto,
    /(?:NFe Ref\.?:[\s\S]*?n[úu]mero:\s*(\d+)|Ref\.\s*NF:\s*(\d+))/i,
  );
  return normalizeNfoNumber(bruto);
}

export function extractOccurrence(texto: string): string {
  const motivo = buscarPadrao(texto, /Motivo:\s*([^\n\r]+)/i);
  if (motivo) return motivo;

  const complemento = buscarPadrao(
    texto,
    /INFORMA[ÇC][ÕO]ES\s+COMPLEMENTARES\s+([^\n\r]+)/i,
  );
  if (complemento && !/Impresso pelo Sistema/i.test(complemento)) {
    return complemento;
  }
  return "";
}

export function extractNfdData(texto: string): NfdExtractedData {
  return {
    nfd: extractNfdNumber(texto),
    issueDate: extractIssueDate(texto),
    valueCents: extractNoteValueCents(texto),
    client: extractClient(texto),
    uf: extractUf(texto),
    nfo: extractNfo(texto),
    occurrence: extractOccurrence(texto),
  };
}

export function validateNfdExtraction(data: NfdExtractedData): NfdValidation {
  const missingFields: string[] = [];
  const issues: string[] = [];

  if (!data.nfd) {
    missingFields.push("nfd");
    issues.push("Número da NFD não encontrado.");
  }
  if (!data.issueDate) {
    missingFields.push("issueDate");
    issues.push("Data de emissão não encontrada.");
  }
  if (data.valueCents === null || data.valueCents <= 0) {
    missingFields.push("valueCents");
    issues.push("Valor da nota não encontrado.");
  }
  if (!data.client) {
    missingFields.push("client");
    issues.push("Cliente/emitente não identificado.");
  }
  if (!data.uf) issues.push("UF não identificada.");
  if (!data.nfo) issues.push("NFO não identificada.");

  return {
    needsReview: missingFields.length > 0,
    missingFields,
    issues,
  };
}

export function convertBrStringToCents(valor: string | null | undefined): number | null {
  if (!valor) return null;
  const match = String(valor).match(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+/);
  if (!match) return null;
  const raw = match[0];
  if (raw.includes(",")) {
    const [inteiro, dec] = raw.replace(/\./g, "").split(",");
    return Number(inteiro) * 100 + Number(dec.padEnd(2, "0").slice(0, 2));
  }
  if (/^\d{1,3}(?:\.\d{3})+$/.test(raw)) {
    return Number(raw.replace(/\./g, "")) * 100;
  }
  const num = Number(raw);
  return Number.isFinite(num) ? Math.round(num * 100) : null;
}

export function nfdNeedsOcr(texto: string): boolean {
  return !texto || texto.trim().length < 20;
}

/** Normalização para evitar clientes duplicados por caixa/acentos/espaços. */
export function normalizeClientName(name: string | null | undefined): string {
  if (!name) return "";
  return String(name)
    .normalize("NFKD")
    .replace(new RegExp("[\\u0300-\\u036f]", "g"), "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Converte DD/MM/AAAA em YYYY-MM-DD (formato date do Postgres). */
export function issueDateToIso(date: string | null | undefined): string | null {
  if (!date) return null;
  const match = String(date).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dia, mes, ano] = match;
  return `${ano}-${mes}-${dia}`;
}
