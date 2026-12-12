import type { NfdStatus } from "./nfd";

export interface ChargeListRow {
  id: string;
  nfText: string;
  clientName: string | null;
  type: string;
  totalCents: number;
  status: "falta_cobrar" | "aprovado" | "cancelado";
  issued: boolean;
  createdAt: string;
  nhbs: string[];
}

export const CHARGE_STATUS_LABELS: Record<string, string> = {
  falta_cobrar: "Falta cobrar",
  aprovado: "Aprovado",
  cancelado: "Cancelado",
};

export const NFD_STATUS_LABELS: Record<NfdStatus, string> = {
  aguardando: "Aguardando",
  processando: "Em processamento",
  processado: "Processado",
  revisao: "Revisão manual",
  falhou: "Falhou",
  duplicado: "Duplicado",
};

export const CHARGE_TYPES = [
  { value: "paletizacao", label: "Paletização" },
  { value: "descarga", label: "Descarga" },
  { value: "diaria", label: "Diária" },
  { value: "pernoite", label: "Pernoite" },
  { value: "armazenagem", label: "Armazenagem" },
] as const;
