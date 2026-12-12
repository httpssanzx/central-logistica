import {
  applyIcms,
  formatCentsOriginal,
  splitCents,
  sumCents,
} from "./money";
import { parseNfList } from "./nhb";
import { calcularDiasArmazenagem } from "./storage-days";

export type ChargeType =
  | "paletizacao"
  | "descarga"
  | "diaria"
  | "pernoite"
  | "armazenagem";

export type ChargeStatus = "falta_cobrar" | "aprovado" | "cancelado";

export interface ChargeNhbInput {
  nhb: string;
  /** Ticket associado explicitamente a este NHB (substitui a associação por cor). */
  ticketText?: string | null;
}

export interface ChargeInput {
  nfText: string;
  totalCents: number;
  type: ChargeType;
  ticketText: string;
  status: ChargeStatus;
  issued: boolean;
  nhbs: ChargeNhbInput[];
  /** Índice de configuração: 1200 = 12%. */
  icmsBasisPoints?: number;
  palletUnitCents?: number;
  today?: Date;
  timeZone?: string;
}

export interface Allocation {
  nhb: string;
  ticket: string;
  allocatedCents: number;
  messageK: string;
  messageL: string;
}

export interface ChargeComputation {
  nfs: string[];
  nfRaw: string;
  typeLabel: string;
  vehicle: string | null;
  storageDays: number | null;
  icmsCents: number;
  totalWithIcmsCents: number;
  collectionMessage: string;
  allocations: Allocation[];
  /** Mensagens K unidas por "\n\n---\n\n" (compatível com a coluna K original). */
  issuanceMessagesText: string;
  /** Mensagens L unidas por "\n\n---\n\n" (compatível com a coluna L original). */
  issuanceWithValueMessagesText: string;
}

const TYPE_LABELS: Record<ChargeType, string> = {
  paletizacao: "paletização",
  descarga: "descarga",
  diaria: "diária",
  pernoite: "pernoite",
  armazenagem: "armazenagem",
};

const DAILY_VEHICLES: Record<number, string> = {
  550: "3/4",
  700: "Toco",
  950: "Truck",
  1600: "Carreta",
};

const STADIA_VEHICLES: Record<number, string> = {
  900: "3/4",
  1200: "Toco",
  1600: "Truck",
  2500: "Carreta",
};

export const DEFAULT_ICMS_BASIS_POINTS = 1200;
export const DEFAULT_PALLET_UNIT_CENTS = 4500;

export function chargeTypeLabel(type: ChargeType): string {
  return TYPE_LABELS[type] ?? type;
}

export function isChargeType(value: string): value is ChargeType {
  return Object.prototype.hasOwnProperty.call(TYPE_LABELS, value);
}

export function isChargeStatus(value: string): value is ChargeStatus {
  return value === "falta_cobrar" || value === "aprovado" || value === "cancelado";
}

export function computeCharge(input: ChargeInput): ChargeComputation {
  if (!Number.isFinite(input.totalCents) || input.totalCents < 0) {
    throw new Error("Valor total inválido.");
  }

  const nfs = parseNfList(input.nfText);
  const nfRaw = String(input.nfText ?? "").trim();
  const icmsBasisPoints = input.icmsBasisPoints ?? DEFAULT_ICMS_BASIS_POINTS;
  const palletUnitCents = input.palletUnitCents ?? DEFAULT_PALLET_UNIT_CENTS;
  const icmsCents = applyIcms(input.totalCents, icmsBasisPoints / 100);
  const totalWithIcmsCents = input.totalCents + icmsCents;
  const typeLabel = chargeTypeLabel(input.type);

  const txtNfCol = nfs.length > 1 ? `Rateado entre as NFs ${nfRaw}` : `NF ${nfRaw}`;
  const valorFormatado = formatCentsOriginal(input.totalCents);
  const valorComIcms = formatCentsOriginal(totalWithIcmsCents);

  let vehicle: string | null = null;
  let storageDays: number | null = null;
  let collectionMessage = "";

  if (input.type === "paletizacao") {
    const qtdPallets = Math.round(input.totalCents / palletUnitCents);
    collectionMessage =
      `Solicito reembolso de paletização. ${txtNfCol}. ` +
      `${qtdPallets} pallets x ${formatCentsOriginal(palletUnitCents)} = ${valorFormatado} + ` +
      `${formatPercent(icmsBasisPoints)} ICMS = ${valorComIcms}.`;
  } else if (input.type === "descarga") {
    collectionMessage =
      `Solicito reembolso de descarga. ${txtNfCol}. ${valorFormatado} + ` +
      `${formatPercent(icmsBasisPoints)} ICMS = ${valorComIcms}.`;
  } else if (input.type === "diaria") {
    const isStadia = String(input.ticketText ?? "").includes(">6h");
    const action = isStadia ? "estadia" : "diária";
    const totalReais = Math.round(input.totalCents / 100);
    const table = isStadia ? STADIA_VEHICLES : DAILY_VEHICLES;
    const found = table[totalReais];
    if (found) vehicle = found;

    collectionMessage =
      `Solicito ${action} de veículo${vehicle ? ` ${vehicle}` : ""}. ` +
      `${valorFormatado} + ${formatPercent(icmsBasisPoints)} ICMS = ${valorComIcms}. ${txtNfCol}`;
  } else if (input.type === "pernoite") {
    collectionMessage =
      "Solicito adicional noturno de 50% do valor do frete original, pois veículo ficou " +
      "por mais de 2h fora do horário comercial no local. " +
      `${valorFormatado} + ${formatPercent(icmsBasisPoints)} ICMS = ${valorComIcms}. ${txtNfCol}`;
  } else if (input.type === "armazenagem") {
    storageDays =
      input.today !== undefined || input.timeZone !== undefined
        ? calcularDiasArmazenagem(input.ticketText, input.today ?? new Date(), input.timeZone)
        : calcularDiasArmazenagem(input.ticketText);
    const textoDias =
      storageDays !== null ? `, totalizando ${storageDays} dias` : "";
    collectionMessage =
      `Solicito ticket referente ao custo de armazenagem da ${txtNfCol}, ` +
      "que permaneceu armazenada nas dependências do depósito no período de " +
      `${input.ticketText}${textoDias}. Valor total do custo: ${valorFormatado} + ` +
      `${formatPercent(icmsBasisPoints)} ICMS = ${valorComIcms}.`;
  }

  const shouldIssue = input.status === "aprovado" && !input.issued;
  const allocations: Allocation[] = [];

  if (shouldIssue && input.nhbs.length > 0) {
    const textsNf =
      input.nhbs.length > 1
        ? `Rateado entre as NFs ${nfRaw}`
        : nfs.length > 1
          ? `Referente as nfs ${nfRaw}`
          : `Referente a NF ${nfRaw}`;

    const values = splitCents(input.totalCents, input.nhbs.length);
    // Tickets globais são usados como fallback por índice, replicando o comportamento original.
    const ticketPool = parseTicketPool(input.ticketText);

    input.nhbs.forEach((item, index) => {
      const ticket =
        item.ticketText?.trim() || ticketPool[index]?.trim() || input.ticketText || "";
      const allocatedCents = values[index] ?? 0;

      const messageK = `${item.nhb}\nTicket ${typeLabel} ${ticket}. ${textsNf}`;
      const messageL =
        `${item.nhb} - ${formatCentsOriginal(allocatedCents)}\n` +
        `Ticket ${typeLabel} ${ticket}. ${textsNf}`;

      allocations.push({
        nhb: item.nhb,
        ticket,
        allocatedCents,
        messageK,
        messageL,
      });
    });

    if (sumCents(allocations.map((a) => a.allocatedCents)) !== input.totalCents) {
      throw new Error("Falha interna na distribuição de valores entre NHBs.");
    }
  }

  return {
    nfs,
    nfRaw,
    typeLabel,
    vehicle,
    storageDays,
    icmsCents,
    totalWithIcmsCents,
    collectionMessage,
    allocations,
    issuanceMessagesText: allocations.map((a) => a.messageK).join("\n\n---\n\n"),
    issuanceWithValueMessagesText: allocations
      .map((a) => a.messageL)
      .join("\n\n---\n\n"),
  };
}

export function formatPercent(basisPoints: number): string {
  const percent = basisPoints / 100;
  return `${String(percent).replace(".", ",")}%`;
}

/**
 * O campo de ticket pode conter vários tickets (um por NHB). O script original
 * associava por cor de rich text; aqui aceitamos separadores explícitos.
 */
export function parseTicketPool(input: string | null | undefined): string[] {
  if (!input) return [];
  return String(input)
    .split(/\s*(?:\||;|\+|\n)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export function validateChargeInput(input: {
  nfText: string;
  totalCents: number | null;
  type: string;
  ticketText: string;
  status: string;
  nhbs: ChargeNhbInput[];
}): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!input.nfText.trim()) issues.push({ field: "nfText", message: "Informe ao menos uma NF." });
  if (input.totalCents === null || input.totalCents <= 0) {
    issues.push({ field: "totalCents", message: "Informe um valor total maior que zero." });
  }
  if (!isChargeType(input.type)) issues.push({ field: "type", message: "Tipo de cobrança inválido." });
  if (!isChargeStatus(input.status)) issues.push({ field: "status", message: "Status inválido." });
  if (!input.ticketText.trim()) {
    issues.push({ field: "ticketText", message: "Informe o ticket ou período." });
  }
  for (const item of input.nhbs) {
    if (!item.nhb.trim()) issues.push({ field: "nhbs", message: "Há NHB em branco." });
  }
  return issues;
}
