import Link from "next/link";
import { BarChart3, Download, FileText, Filter } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TableContainer, Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { CHARGE_STATUS_LABELS, NFD_STATUS_LABELS } from "@/lib/core/labels";
import { chargeTypeLabel } from "@/lib/core/charges";
import { formatCents } from "@/lib/core/money";
import { getReportData, normalizeReportFilters } from "@/lib/server/reports";
import { formatDateBR } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Relatórios" };

export default async function RelatoriosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = normalizeReportFilters(params);
  const supabase = await createSupabaseServerClient();
  const data = await getReportData(supabase, filters);

  const exportQuery = new URLSearchParams({
    from: filters.from,
    to: filters.to,
    status: filters.status,
    type: filters.type,
    client: filters.client,
  }).toString();

  const maxType = Math.max(1, ...data.charges.byType.map((item) => item.totalCents));

  return (
    <>
      <PageHeader
        title="Relatórios"
        description="Consulte cobranças e NFDs por período, status, tipo e cliente. Exporte os dados quando precisar."
        actions={
          <div className="flex gap-2">
            <a
              href={`/api/reports/export?format=csv&${exportQuery}`}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <Download className="h-4 w-4" /> CSV
            </a>
            <a
              href={`/api/reports/export?format=pdf&${exportQuery}`}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-3 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
            >
              <FileText className="h-4 w-4" /> PDF
            </a>
          </div>
        }
      />

      <form className="mb-5 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-card sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-slate-400">
            De
          </label>
          <Input type="date" name="from" defaultValue={filters.from} />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-slate-400">
            Até
          </label>
          <Input type="date" name="to" defaultValue={filters.to} />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-slate-400">
            Status
          </label>
          <Select name="status" defaultValue={filters.status}>
            <option value="all">Todos</option>
            <option value="falta_cobrar">Falta cobrar</option>
            <option value="aprovado">Aprovado</option>
            <option value="cancelado">Cancelado</option>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-slate-400">
            Tipo
          </label>
          <Select name="type" defaultValue={filters.type}>
            <option value="all">Todos</option>
            <option value="paletizacao">Paletização</option>
            <option value="descarga">Descarga</option>
            <option value="diaria">Diária</option>
            <option value="pernoite">Pernoite</option>
            <option value="armazenagem">Armazenagem</option>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-slate-400">
            Cliente
          </label>
          <Input name="client" defaultValue={filters.client} placeholder="Nome do cliente" />
        </div>
        <div className="flex items-end">
          <Button type="submit" variant="secondary" className="w-full">
            <Filter className="h-4 w-4" /> Aplicar
          </Button>
        </div>
      </form>

      {data.error && (
        <Card className="mb-5 border-red-100 bg-red-50/50 p-4">
          <p className="text-xs text-red-700">Falha parcial ao consultar dados: {data.error}</p>
        </Card>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Cobranças no período" value={String(data.charges.count)} hint={`${data.charges.faltaCobrar} falta(m) cobrar`} />
        <SummaryCard label="Valor total" value={formatCents(data.charges.totalCents)} hint="Sem ICMS" />
        <SummaryCard label="ICMS calculado" value={formatCents(data.charges.icmsCents)} hint={`Total com ICMS ${formatCents(data.charges.totalWithIcmsCents)}`} />
        <SummaryCard label="Emitidas" value={String(data.charges.emitidas)} hint={`${data.charges.aprovadas} aprovada(s)`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Cobranças por tipo</h2>
            <BarChart3 className="h-4 w-4 text-slate-400" />
          </div>
          <div className="space-y-3">
            {data.charges.byType.length === 0 && (
              <p className="text-xs text-slate-500">Nenhum registro no período.</p>
            )}
            {data.charges.byType.map((item) => (
              <div key={item.key}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="capitalize text-slate-600">{chargeTypeLabel(item.key as never)}</span>
                  <span className="text-slate-500">
                    {item.count} · {formatCents(item.totalCents)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-brand-500"
                    style={{ width: `${Math.max(4, (item.totalCents / maxType) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Cobranças por status</h2>
          </div>
          <div className="space-y-2">
            {data.charges.byStatus.length === 0 && (
              <p className="text-xs text-slate-500">Nenhum registro no período.</p>
            )}
            {data.charges.byStatus.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2"
              >
                <Badge
                  variant={
                    item.key === "aprovado"
                      ? "green"
                      : item.key === "falta_cobrar"
                        ? "amber"
                        : "neutral"
                  }
                >
                  {CHARGE_STATUS_LABELS[item.key] ?? item.key}
                </Badge>
                <span className="text-xs text-slate-600">
                  {item.count} registro(s) · {formatCents(item.totalCents)}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">NFDs no período</h2>
            <span className="text-xs text-slate-400">{data.nfds.count} total</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {data.nfds.byStatus.length === 0 && (
              <p className="text-xs text-slate-500">Nenhuma NFD no período.</p>
            )}
            {data.nfds.byStatus.map((item) => (
              <Badge key={item.key} variant="neutral">
                {NFD_STATUS_LABELS[item.key as keyof typeof NFD_STATUS_LABELS] ?? item.key}:{" "}
                {item.count}
              </Badge>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {data.nfds.bySegment.map((item) => (
              <div key={item.key} className="rounded-lg bg-slate-50 px-3 py-2">
                <p className="text-[10px] text-slate-400">{item.label}</p>
                <p className="text-sm font-semibold text-slate-800">{item.count}</p>
              </div>
            ))}
          </div>
          {data.nfds.topUfs.length > 0 && (
            <div className="mt-4">
              <p className="mb-1.5 text-[10px] uppercase tracking-wide text-slate-400">
                UFs mais frequentes
              </p>
              <div className="flex flex-wrap gap-1">
                {data.nfds.topUfs.map((item) => (
                  <span
                    key={item.uf}
                    className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                  >
                    {item.uf} · {item.count}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">Resumo financeiro</h2>
          <dl className="space-y-2 text-xs">
            <Row label="Valor sem ICMS" value={formatCents(data.charges.totalCents)} />
            <Row label="ICMS (12%)" value={formatCents(data.charges.icmsCents)} />
            <Row label="Valor com ICMS" value={formatCents(data.charges.totalWithIcmsCents)} />
            <Row
              label="Ticket médio"
              value={
                data.charges.count > 0
                  ? formatCents(Math.round(data.charges.totalCents / data.charges.count))
                  : "—"
              }
            />
          </dl>
        </Card>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Lançamentos</h2>
          <span className="text-xs text-slate-400">Até 50 registros na prévia</span>
        </div>
        <TableContainer>
          <Table>
            <THead>
              <TR>
                <TH>NF</TH>
                <TH>Cliente</TH>
                <TH>Tipo</TH>
                <TH>Status</TH>
                <TH className="text-right">Valor</TH>
                <TH className="text-right">Com ICMS</TH>
                <TH>Data</TH>
              </TR>
            </THead>
            <TBody>
              {data.charges.rows.slice(0, 50).map((row) => (
                <TR key={row.id}>
                  <TD className="font-medium text-slate-800">{row.nf_text}</TD>
                  <TD className="text-xs">{row.client_name || "—"}</TD>
                  <TD className="text-xs capitalize">{chargeTypeLabel(row.type as never)}</TD>
                  <TD>
                    <Badge
                      variant={
                        row.issued
                          ? "blue"
                          : row.status === "aprovado"
                            ? "green"
                            : row.status === "falta_cobrar"
                              ? "amber"
                              : "neutral"
                      }
                    >
                      {row.issued ? "Emitida" : CHARGE_STATUS_LABELS[row.status] ?? row.status}
                    </Badge>
                  </TD>
                  <TD className="text-right text-xs">{formatCents(row.total_cents)}</TD>
                  <TD className="text-right text-xs">{formatCents(row.total_with_icms_cents)}</TD>
                  <TD className="text-xs">{formatDateBR(row.created_at)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {data.charges.rows.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-slate-500">
              Nenhuma cobrança encontrada no período selecionado.
            </p>
          )}
        </TableContainer>
      </div>

      <p className="mt-4 text-[11px] text-slate-400">
        O período considera a data de cadastro dos registros no sistema.{" "}
        <Link href="/relatorios" className="underline hover:text-slate-600">
          Limpar filtros
        </Link>
      </p>
    </>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-[11px] text-slate-400">{hint}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0 last:pb-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-800">{value}</dd>
    </div>
  );
}
