import type { ChargePayload } from "./charges-service";
import { isChargeType, isChargeStatus } from "../core/charges";
import type { ChargeStatus, ChargeType } from "../core/charges";
import { extractNhbsFromText, normalizeNhb } from "../core/nhb";
import { parseMoneyToCents } from "../core/money";

export type ImportField =
  | "nf"
  | "client"
  | "type"
  | "ticket"
  | "value"
  | "status"
  | "issued"
  | "nhb"
  | "nhbTicket";

export type ImportMapping = Record<ImportField, string | null>;

export const IMPORT_FIELDS: Array<{
  key: ImportField;
  label: string;
  required: boolean;
  hint: string;
}> = [
  { key: "nf", label: "NF(s)", required: true, hint: "Número(s) da nota fiscal" },
  { key: "value", label: "Valor total", required: true, hint: "Valor em reais" },
  { key: "type", label: "Tipo", required: true, hint: "Paletização, descarga, diária, pernoite ou armazenagem" },
  { key: "ticket", label: "Ticket / período", required: true, hint: "Descrição do ticket" },
  { key: "client", label: "Cliente", required: false, hint: "Nome do cliente" },
  { key: "status", label: "Status", required: false, hint: "Falta cobrar, aprovado ou cancelado" },
  { key: "issued", label: "Emitido", required: false, hint: "Sim/Não" },
  { key: "nhb", label: "NHB(s)", required: false, hint: "Um ou vários NHBs" },
  { key: "nhbTicket", label: "Ticket por NHB", required: false, hint: "Separado por | quando houver vários" },
];

const ALIASES: Record<ImportField, string[]> = {
  nf: ["nf", "nfs", "notafiscal", "nfnota", "numeronf", "nfnumero", "nota", "notas"],
  client: ["cliente", "nomecliente", "client", "emitente", "sacado"],
  type: ["tipo", "tipocobranca", "tiposervico", "servico", "tipodecobranca", "categoria"],
  ticket: ["ticket", "periodo", "descricao", "descricaoticket", "tickettexto", "detalhe"],
  value: ["valor", "valortotal", "total", "valorcobranca", "valornota", "montante"],
  status: ["status", "situacao", "etapa"],
  issued: ["emitido", "emitida", "emissao", "cobrancaemitida", "foiemitida"],
  nhb: ["nhb", "nhbs", "codigonhb", "codnhb"],
  nhbTicket: ["tickethnb", "ticketdonhb", "ticketpor nhb", "tickethb"],
};

export function slugHeader(value: string): string {
  return value
    .normalize("NFKD")
    .replace(new RegExp("[\\u0300-\\u036f]", "g"), "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function suggestMapping(headers: string[]): ImportMapping {
  const mapping = {} as ImportMapping;
  const used = new Set<string>();

  for (const field of IMPORT_FIELDS) {
    mapping[field.key] = null;
  }

  // Primeiro tenta correspondência exata, depois por trecho.
  for (const field of IMPORT_FIELDS) {
    for (const header of headers) {
      const slug = slugHeader(header);
      if (!slug || used.has(header)) continue;
      if (ALIASES[field.key].some((alias) => slug === alias)) {
        mapping[field.key] = header;
        used.add(header);
        break;
      }
    }
  }

  for (const field of IMPORT_FIELDS) {
    if (mapping[field.key]) continue;
    for (const header of headers) {
      const slug = slugHeader(header);
      if (!slug || (used.has(header) && field.key !== "nhbTicket")) continue;
      if (ALIASES[field.key].some((alias) => alias.length > 2 && slug.includes(alias))) {
        mapping[field.key] = header;
        used.add(header);
        break;
      }
    }
  }

  return mapping;
}

export function scoreHeaderRow(row: string[]): number {
  const mapping = suggestMapping(row.filter((cell) => String(cell ?? "").trim() !== ""));
  return Object.values(mapping).filter(Boolean).length;
}

export function detectHeaderRow(matrix: unknown[][]): number {
  const limit = Math.min(matrix.length, 6);
  let bestIndex = 0;
  let bestScore = -1;

  for (let index = 0; index < limit; index++) {
    const row = matrix[index] ?? [];
    const nonEmpty = row.filter((cell) => String(cell ?? "").trim() !== "").length;
    if (nonEmpty === 0) continue;
    const score = scoreHeaderRow(row.map((cell) => String(cell ?? "")));
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  if (bestScore < 1) {
    return matrix.findIndex((row) =>
      (row ?? []).some((cell) => String(cell ?? "").trim() !== ""),
    );
  }
  return bestIndex;
}

export function matrixToRows(matrix: unknown[][]): {
  headers: string[];
  rows: Array<Record<string, unknown>>;
  headerRowIndex: number;
} {
  const headerRowIndex = Math.max(0, detectHeaderRow(matrix));
  const rawHeaders = (matrix[headerRowIndex] ?? []).map((cell) => String(cell ?? "").trim());

  const seen = new Map<string, number>();
  const headers = rawHeaders.map((header, index) => {
    let name = header || `Coluna ${index + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    if (count > 0) name = `${name} (${count + 1})`;
    return name;
  });

  const rows: Array<Record<string, unknown>> = [];
  for (let index = headerRowIndex + 1; index < matrix.length; index++) {
    const row = matrix[index] ?? [];
    const hasValue = row.some((cell) => String(cell ?? "").trim() !== "");
    if (!hasValue) continue;
    const record: Record<string, unknown> = {};
    headers.forEach((header, column) => {
      record[header] = row[column] ?? "";
    });
    rows.push(record);
  }

  return { headers, rows, headerRowIndex };
}

function csvValue(raw: Record<string, unknown>, header: string | null): string {
  if (!header) return "";
  const value = raw[header];
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "sim" : "nao";
  if (typeof value === "number") return String(value);
  return String(value).trim();
}

const TYPE_MAP: Record<string, ChargeType> = {
  paletizacao: "paletizacao",
  paletizacaoespecial: "paletizacao",
  pallets: "paletizacao",
  descarga: "descarga",
  descarregamento: "descarga",
  diaria: "diaria",
  diarias: "diaria",
  pernoite: "pernoite",
  adicionalnoturno: "pernoite",
  armazenagem: "armazenagem",
  custoarmazenagem: "armazenagem",
  custodealocagem: "armazenagem",
};

function parseType(value: string): ChargeType | null {
  if (isChargeType(value)) return value;
  return TYPE_MAP[slugHeader(value)] ?? null;
}

function parseStatus(value: string, issued: boolean): ChargeStatus | null {
  const slug = slugHeader(value);
  if (!slug) return issued ? "aprovado" : "falta_cobrar";
  const map: Record<string, ChargeStatus> = {
    faltacobrar: "falta_cobrar",
    pendente: "falta_cobrar",
    aprovado: "aprovado",
    aprovada: "aprovado",
    autorizado: "aprovado",
    cancelado: "cancelado",
    cancelada: "cancelado",
  };
  if (map[slug]) return map[slug];
  if (isChargeStatus(value)) return value;
  return null;
}

function parseIssued(value: string): boolean | null {
  const slug = slugHeader(value);
  if (!slug) return false;
  if (["sim", "s", "true", "1", "x", "emitido", "emitida", "yes"].includes(slug)) return true;
  if (["nao", "n", "false", "0", "naoemitido", "naoemitida", "no"].includes(slug)) return false;
  return null;
}

function parseNhbs(value: string): string[] {
  const prefixed = extractNhbsFromText(value);
  if (prefixed.length > 0) return prefixed;
  return value
    .split(/[,;/+|\s]+/)
    .map((part) => part.trim())
    .filter((part) => /^\d+(?:[-\s]?\d+)*$/.test(part))
    .map((part) => normalizeNhb(`NHB ${part}`))
    .filter(Boolean);
}

function parseTicketPool(value: string): string[] {
  return value
    .split(/\s*\|\s*|\r?\n|\s+\/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export interface RowError {
  field?: string;
  message: string;
}

export interface MappedRow {
  payload: ChargePayload | null;
  errors: RowError[];
  warnings: string[];
}

export function mapImportRow(
  raw: Record<string, unknown>,
  mapping: ImportMapping,
): MappedRow {
  const errors: RowError[] = [];
  const warnings: string[] = [];

  const nfText = csvValue(raw, mapping.nf);
  if (!nfText) errors.push({ field: "nf", message: "NF não informada." });

  const totalCents = parseMoneyToCents(csvValue(raw, mapping.value));
  if (totalCents === null || totalCents <= 0) {
    errors.push({ field: "value", message: "Valor inválido ou ausente." });
  }

  const typeRaw = csvValue(raw, mapping.type);
  const type = parseType(typeRaw);
  if (!type) {
    errors.push({
      field: "type",
      message: `Tipo não reconhecido: "${typeRaw}". Use paletização, descarga, diária, pernoite ou armazenagem.`,
    });
  }

  const ticketText = csvValue(raw, mapping.ticket);
  if (!ticketText) errors.push({ field: "ticket", message: "Ticket/período não informado." });

  const issuedValue = csvValue(raw, mapping.issued);
  const issued = parseIssued(issuedValue);
  if (issued === null) {
    errors.push({ field: "issued", message: `Valor de "emitido" não reconhecido: "${issuedValue}".` });
  }

  const statusValue = csvValue(raw, mapping.status);
  const status = parseStatus(statusValue, issued ?? false);
  if (!status) {
    errors.push({ field: "status", message: `Status não reconhecido: "${statusValue}".` });
  }

  const nhbCodes = parseNhbs(csvValue(raw, mapping.nhb));
  const ticketPool = parseTicketPool(csvValue(raw, mapping.nhbTicket));

  const nhbs = nhbCodes.map((nhb, index) => ({
    nhb,
    ticketText: ticketPool[index] ?? (ticketPool.length === 1 ? ticketPool[0] : null),
  }));

  if ((status ?? "falta_cobrar") === "aprovado" && nhbs.length === 0) {
    warnings.push("Cobrança aprovada sem NHB: nenhuma mensagem de emissão será gerada.");
  }

  if (errors.length > 0 || !type || !status || totalCents === null) {
    return { payload: null, errors, warnings };
  }

  const payload: ChargePayload = {
    nfText,
    clientName: csvValue(raw, mapping.client) || null,
    type,
    ticketText,
    totalCents,
    status,
    issued: Boolean(issued),
    nhbs,
  };

  return { payload, errors, warnings };
}

export function duplicateKey(payload: ChargePayload): string {
  return `${payload.nfText.trim().toLowerCase()}|${payload.type}|${payload.totalCents}`;
}
