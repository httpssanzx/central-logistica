import type { SupabaseClient } from "@supabase/supabase-js";
import { chargeTypeLabel } from "../core/charges";
import { CHARGE_STATUS_LABELS, NFD_STATUS_LABELS } from "../core/labels";
import { formatCents } from "../core/money";

export interface ReportFilters {
  from: string;
  to: string;
  status: string;
  type: string;
  client: string;
}

export interface ReportChargeRow {
  id: string;
  nf_text: string;
  client_name: string | null;
  type: string;
  status: string;
  issued: boolean;
  total_cents: number;
  total_with_icms_cents: number;
  created_at: string;
}

interface GroupTotals {
  key: string;
  label: string;
  count: number;
  totalCents: number;
}

export interface ReportData {
  filters: ReportFilters;
  charges: {
    rows: ReportChargeRow[];
    count: number;
    totalCents: number;
    icmsCents: number;
    totalWithIcmsCents: number;
    faltaCobrar: number;
    aprovadas: number;
    emitidas: number;
    byStatus: GroupTotals[];
    byType: GroupTotals[];
  };
  nfds: {
    count: number;
    byStatus: Array<{ key: string; label: string; count: number }>;
    bySegment: Array<{ key: string; label: string; count: number }>;
    topUfs: Array<{ uf: string; count: number }>;
  };
  error: string | null;
}

const DEFAULT_STATUS = "all";
const DEFAULT_TYPE = "all";

export function normalizeReportFilters(
  params: Record<string, string | string[] | undefined>,
): ReportFilters {
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  const iso = (date: Date) => date.toISOString().slice(0, 10);

  const from = sanitizeDate(params.from) ?? iso(firstDay);
  const to = sanitizeDate(params.to) ?? iso(now);
  const status = typeof params.status === "string" ? params.status : DEFAULT_STATUS;
  const type = typeof params.type === "string" ? params.type : DEFAULT_TYPE;
  const client = typeof params.client === "string" ? params.client.trim().slice(0, 120) : "";

  return {
    from,
    to,
    status: ["all", "falta_cobrar", "aprovado", "cancelado"].includes(status)
      ? status
      : DEFAULT_STATUS,
    type: [
      "all",
      "paletizacao",
      "descarga",
      "diaria",
      "pernoite",
      "armazenagem",
    ].includes(type)
      ? type
      : DEFAULT_TYPE,
    client,
  };
}

function sanitizeDate(value: string | string[] | undefined): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : value;
}

export async function getReportData(
  client: SupabaseClient,
  filters: ReportFilters,
): Promise<ReportData> {
  const start = `${filters.from}T00:00:00`;
  const end = `${filters.to}T23:59:59`;

  let chargesQuery = client
    .from("charges")
    .select(
      "id, nf_text, client_name, type, status, issued, total_cents, total_with_icms_cents, created_at",
    )
    .gte("created_at", start)
    .lte("created_at", end)
    .order("created_at", { ascending: false })
    .limit(5000);

  if (filters.status !== "all") chargesQuery = chargesQuery.eq("status", filters.status);
  if (filters.type !== "all") chargesQuery = chargesQuery.eq("type", filters.type);
  if (filters.client) chargesQuery = chargesQuery.ilike("client_name", `%${filters.client}%`);

  const { data: chargeData, error: chargeError } = await chargesQuery;

  const rows = (chargeData ?? []) as ReportChargeRow[];
  const totalCents = rows.reduce((sum, row) => sum + Number(row.total_cents), 0);
  const totalWithIcmsCents = rows.reduce(
    (sum, row) => sum + Number(row.total_with_icms_cents),
    0,
  );
  const icmsCents = totalWithIcmsCents - totalCents;

  const byStatusMap = new Map<string, GroupTotals>();
  const byTypeMap = new Map<string, GroupTotals>();

  for (const row of rows) {
    const status = byStatusMap.get(row.status) ?? {
      key: row.status,
      label: CHARGE_STATUS_LABELS[row.status] ?? row.status,
      count: 0,
      totalCents: 0,
    };
    status.count += 1;
    status.totalCents += Number(row.total_cents);
    byStatusMap.set(row.status, status);

    const type = byTypeMap.get(row.type) ?? {
      key: row.type,
      label: chargeTypeLabel(row.type as never),
      count: 0,
      totalCents: 0,
    };
    type.count += 1;
    type.totalCents += Number(row.total_cents);
    byTypeMap.set(row.type, type);
  }

  const { data: nfdData, error: nfdError } = await client
    .from("nfds")
    .select("status, segment, uf, created_at")
    .gte("created_at", start)
    .lte("created_at", end)
    .limit(5000);

  const nfdRows = (nfdData ?? []) as Array<{
    status: string;
    segment: string;
    uf: string | null;
  }>;

  const nfdByStatus = new Map<string, number>();
  const nfdBySegment = new Map<string, number>();
  const nfdByUf = new Map<string, number>();

  for (const row of nfdRows) {
    nfdByStatus.set(row.status, (nfdByStatus.get(row.status) ?? 0) + 1);
    nfdBySegment.set(row.segment, (nfdBySegment.get(row.segment) ?? 0) + 1);
    if (row.uf) nfdByUf.set(row.uf, (nfdByUf.get(row.uf) ?? 0) + 1);
  }

  const segmentLabels: Record<string, string> = {
    bettanin_superpro: "Bettanin/Superpro",
    sanremo_ordene: "Sanremo/Ordene",
  };

  return {
    filters,
    charges: {
      rows,
      count: rows.length,
      totalCents,
      icmsCents,
      totalWithIcmsCents,
      faltaCobrar: rows.filter((row) => row.status === "falta_cobrar").length,
      aprovadas: rows.filter((row) => row.status === "aprovado").length,
      emitidas: rows.filter((row) => row.issued).length,
      byStatus: [...byStatusMap.values()].sort((a, b) => b.count - a.count),
      byType: [...byTypeMap.values()].sort((a, b) => b.totalCents - a.totalCents),
    },
    nfds: {
      count: nfdRows.length,
      byStatus: [...nfdByStatus.entries()]
        .map(([key, count]) => ({
          key,
          label: NFD_STATUS_LABELS[key as keyof typeof NFD_STATUS_LABELS] ?? key,
          count,
        }))
        .sort((a, b) => b.count - a.count),
      bySegment: [...nfdBySegment.entries()]
        .map(([key, count]) => ({ key, label: segmentLabels[key] ?? key, count }))
        .sort((a, b) => b.count - a.count),
      topUfs: [...nfdByUf.entries()]
        .map(([uf, count]) => ({ uf, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
    },
    error: chargeError?.message ?? nfdError?.message ?? null,
  };
}

export function reportToCsv(data: ReportData): string {
  const header = [
    "NF",
    "Cliente",
    "Tipo",
    "Status",
    "Emitida",
    "Valor (R$)",
    "Valor com ICMS (R$)",
    "Criada em",
  ];
  const lines = [header.join(";")];

  for (const row of data.charges.rows) {
    lines.push(
      [
        csvCell(row.nf_text),
        csvCell(row.client_name ?? ""),
        csvCell(chargeTypeLabel(row.type as never)),
        csvCell(CHARGE_STATUS_LABELS[row.status] ?? row.status),
        csvCell(row.issued ? "Sim" : "Não"),
        csvCell((row.total_cents / 100).toFixed(2).replace(".", ",")),
        csvCell((row.total_with_icms_cents / 100).toFixed(2).replace(".", ",")),
        csvCell(new Date(row.created_at).toLocaleString("pt-BR")),
      ].join(";"),
    );
  }

  const summary = [
    "",
    `Relatório de cobranças de ${data.filters.from} a ${data.filters.to}`,
    `Registros;${data.charges.count}`,
    `Valor total;${(data.charges.totalCents / 100).toFixed(2).replace(".", ",")}`,
    `ICMS total;${(data.charges.icmsCents / 100).toFixed(2).replace(".", ",")}`,
    `Valor com ICMS;${(data.charges.totalWithIcmsCents / 100).toFixed(2).replace(".", ",")}`,
  ];

  return `﻿${[...lines, ...summary].join("\r\n")}`;
}

function csvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function reportPdfSections(data: ReportData) {
  return [
    {
      heading: "Resumo de cobranças",
      lines: [
        `Período: ${data.filters.from} a ${data.filters.to}`,
        `Registros: ${data.charges.count}`,
        `Valor total: ${formatCents(data.charges.totalCents)}`,
        `ICMS: ${formatCents(data.charges.icmsCents)}`,
        `Valor com ICMS: ${formatCents(data.charges.totalWithIcmsCents)}`,
        `Falta cobrar: ${data.charges.faltaCobrar} · Aprovadas: ${data.charges.aprovadas} · Emitidas: ${data.charges.emitidas}`,
      ],
    },
    {
      heading: "Cobranças por status",
      lines:
        data.charges.byStatus.length > 0
          ? data.charges.byStatus.map(
              (item) => `${item.label}: ${item.count} registro(s) · ${formatCents(item.totalCents)}`,
            )
          : ["Nenhum registro."],
    },
    {
      heading: "Cobranças por tipo",
      lines:
        data.charges.byType.length > 0
          ? data.charges.byType.map(
              (item) => `${item.label}: ${item.count} registro(s) · ${formatCents(item.totalCents)}`,
            )
          : ["Nenhum registro."],
    },
    {
      heading: "NFDs no período",
      lines: [
        `Total: ${data.nfds.count}`,
        ...data.nfds.byStatus.map((item) => `${item.label}: ${item.count}`),
        ...data.nfds.bySegment.map((item) => `${item.label}: ${item.count}`),
      ],
    },
    {
      heading: "Lançamentos",
      lines:
        data.charges.rows.length > 0
          ? data.charges.rows
              .slice(0, 200)
              .map(
                (row) =>
                  `${row.nf_text} · ${row.client_name ?? "sem cliente"} · ${
                    CHARGE_STATUS_LABELS[row.status] ?? row.status
                  }${row.issued ? " (emitida)" : ""} · ${formatCents(row.total_cents)}`,
              )
          : ["Nenhum lançamento no período."],
    },
  ];
}
