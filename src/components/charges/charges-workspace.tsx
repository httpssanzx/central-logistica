"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Download,
  Eye,
  FileDown,
  FileText,
  History,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { TableContainer, Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Drawer } from "@/components/ui/drawer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CopyButton } from "@/components/ui/copy-button";
import { ChargeStatusBadge } from "@/components/status-badge";
import { EmptyState, Spinner } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { ChargeForm } from "@/components/charges/charge-form";
import { CHARGE_TYPES, CHARGE_STATUS_LABELS } from "@/lib/core/labels";
import { chargeTypeLabel } from "@/lib/core/charges";
import { formatCents } from "@/lib/core/money";
import { cn, formatDateBR, formatDateTimeBR, relativeTime } from "@/lib/utils";
import type { ChargeEventRow, ChargeRow } from "@/lib/types";

interface ChargesWorkspaceProps {
  initialCharges: ChargeRow[];
  total: number;
  page: number;
  pageSize: number;
  icmsBasisPoints: number;
  palletUnitCents: number;
  q: string;
  status: string;
  type: string;
}

type DetailTab = "mensagens" | "rateio" | "historico";

function splitBlocks(text: string): string[] {
  return text
    .split("\n\n---\n\n")
    .map((block) => block.trim())
    .filter(Boolean);
}

export function ChargesWorkspace({
  initialCharges,
  total: initialTotal,
  page: initialPage,
  pageSize,
  icmsBasisPoints,
  palletUnitCents,
  q,
  status,
  type,
}: ChargesWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const [charges, setCharges] = React.useState<ChargeRow[]>(initialCharges);
  const [total, setTotal] = React.useState(initialTotal);
  const [page, setPage] = React.useState(initialPage);

  const [formOpen, setFormOpen] = React.useState(false);
  const [formInitial, setFormInitial] = React.useState<ChargeRow | null>(null);
  const [detailOpen, setDetailOpen] = React.useState(false);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detail, setDetail] = React.useState<ChargeRow | null>(null);
  const [events, setEvents] = React.useState<ChargeEventRow[]>([]);
  const [detailTab, setDetailTab] = React.useState<DetailTab>("mensagens");
  const [actionLoading, setActionLoading] = React.useState(false);
  const [confirmIssue, setConfirmIssue] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<ChargeRow | null>(null);
  const [pdfLoading, setPdfLoading] = React.useState(false);

  const totalPages = React.useMemo(() => Math.max(1, Math.ceil(total / pageSize)), [total, pageSize]);

  function updateLocalCharge(updated: ChargeRow) {
    setCharges((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    if (detail?.id === updated.id) {
      setDetail(updated);
    }
  }

  function pageHref(target: number): string {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(target));
    return `/cobrancas?${params.toString()}`;
  }

  async function openDetail(charge: ChargeRow) {
    setDetail(charge);
    setEvents([]);
    setDetailOpen(true);
    setDetailTab("mensagens");
    setDetailLoading(true);
    try {
      const response = await fetch(`/api/charges/${charge.id}`);
      const data = (await response.json()) as {
        charge?: ChargeRow;
        events?: ChargeEventRow[];
        error?: string;
      };
      if (!response.ok || !data.charge) throw new Error(data.error ?? "Falha ao abrir cobranca.");
      setDetail(data.charge);
      setEvents(data.events ?? []);
    } catch (error) {
      toast({
        tone: "error",
        title: "Nao foi possivel carregar o detalhe",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setDetailLoading(false);
    }
  }

  function buildPayload(charge: ChargeRow, overrides: Partial<Record<string, unknown>> = {}) {
    return {
      nfText: charge.nf_text,
      clientName: charge.client_name,
      type: charge.type,
      ticketText: charge.ticket_text,
      totalCents: charge.total_cents,
      status: charge.status,
      issued: charge.issued,
      nhbs: [...(charge.charge_nhbs ?? [])]
        .sort((a, b) => a.position - b.position)
        .map((item) => ({ nhb: item.nhb_code, ticketText: item.ticket_text })),
      ...overrides,
    };
  }

  async function patchCharge(charge: ChargeRow, overrides: Record<string, unknown>, message: string) {
    setActionLoading(true);
    try {
      const response = await fetch(`/api/charges/${charge.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(charge, overrides)),
      });
      const data = (await response.json()) as { charge?: ChargeRow; error?: string };
      if (!response.ok || !data.charge) throw new Error(data.error ?? "Falha ao atualizar.");
      toast({ tone: "success", title: message });
      updateLocalCharge(data.charge);
      setConfirmIssue(false);
    } catch (error) {
      toast({
        tone: "error",
        title: "Acao nao concluida",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setActionLoading(false);
    }
  }

  async function generatePdf() {
    setPdfLoading(true);
    try {
      const response = await fetch("/api/charges/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Falha ao gerar PDF.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `emissoes-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast({ tone: "success", title: "PDF gerado", description: "O download comecou." });
    } catch (error) {
      toast({
        tone: "error",
        title: "PDF nao gerado",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setPdfLoading(false);
    }
  }

  async function confirmDeleteCharge() {
    if (!deleteTarget) return;
    setActionLoading(true);
    try {
      const response = await fetch(`/api/charges/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao excluir.");

      setCharges((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      setTotal((t) => t - 1);
      if (detail?.id === deleteTarget.id) {
        setDetailOpen(false);
        setDetail(null);
      }
      setDeleteTarget(null);
      setConfirmDelete(false);
      toast({ tone: "success", title: "Cobranca excluida" });
    } catch (error) {
      toast({
        tone: "error",
        title: "Nao foi possivel excluir",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setActionLoading(false);
    }
  }

  const messages = detail
    ? {
        collection: detail.collection_message,
        issuance: splitBlocks(detail.issuance_messages),
        issuanceValues: splitBlocks(detail.issuance_with_value_messages),
      }
    : null;

  return (
    <>
      <form className="mb-4 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-card sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Buscar por NF, cliente ou NHB..."
            className="pl-9"
          />
        </div>
        <Select name="status" defaultValue={status || "all"} className="sm:w-44">
          <option value="all">Todos os status</option>
          <option value="falta_cobrar">Falta cobrar</option>
          <option value="aprovado">Aprovado</option>
          <option value="emitida">Emitida</option>
          <option value="cancelado">Cancelado</option>
        </Select>
        <Select name="type" defaultValue={type || "all"} className="sm:w-40">
          <option value="all">Todos os tipos</option>
          {CHARGE_TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
        <div className="flex gap-2 sm:ml-auto">
          <Button
            type="button"
            variant="secondary"
            onClick={generatePdf}
            loading={pdfLoading}
            title="Gera PDF das mensagens de emissao aprovadas"
          >
            <FileDown className="h-4 w-4" /> PDF emissoes
          </Button>
          <Button
            type="button"
            onClick={() => {
              setFormInitial(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Nova cobranca
          </Button>
        </div>
      </form>

      {charges.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="Nenhuma cobranca encontrada"
          description={
            q || status || type
              ? "Ajuste os filtros ou limpe a busca para ver todos os registros."
              : "Crie a primeira cobranca para comecar. As mensagens e o rateio entre NHBs sao gerados automaticamente."
          }
          action={
            <Button
              onClick={() => {
                setFormInitial(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Nova cobranca
            </Button>
          }
        />
      ) : (
        <TableContainer>
          <Table>
            <THead>
              <TR>
                <TH>NF / Cliente</TH>
                <TH>NHB</TH>
                <TH>Tipo</TH>
                <TH>Valor</TH>
                <TH>Status</TH>
                <TH>Criada</TH>
                <TH className="w-28 text-right">Acoes</TH>
              </TR>
            </THead>
            <TBody>
              {charges.map((charge) => (
                <TR key={charge.id}>
                  <TD>
                    <button
                      type="button"
                      onClick={() => openDetail(charge)}
                      className="text-left"
                    >
                      <span className="block font-medium text-slate-900">{charge.nf_text}</span>
                      <span className="block text-xs text-slate-500">
                        {charge.client_name || "Cliente nao informado"}
                      </span>
                    </button>
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {[...(charge.charge_nhbs ?? [])]
                        .sort((a, b) => a.position - b.position)
                        .map((item) => (
                          <span
                            key={item.id}
                            className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                          >
                            {item.nhb_code}
                          </span>
                        ))}
                      {(charge.charge_nhbs ?? []).length === 0 && (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </div>
                  </TD>
                  <TD className="capitalize">{chargeTypeLabel(charge.type)}</TD>
                  <TD>
                    <span className="font-medium">{formatCents(charge.total_cents)}</span>
                    <span className="block text-[10px] text-slate-400">
                      + ICMS {formatCents(charge.total_with_icms_cents)}
                    </span>
                  </TD>
                  <TD>
                    <ChargeStatusBadge status={charge.status} issued={charge.issued} />
                  </TD>
                  <TD className="whitespace-nowrap text-xs text-slate-500">
                    {formatDateBR(charge.created_at)}
                  </TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openDetail(charge)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Ver detalhes"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormInitial(charge);
                          setFormOpen(true);
                        }}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Editar"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget(charge);
                          setConfirmDelete(true);
                        }}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Excluir cobranca"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                      <a
                        href={`/api/charges/${charge.id}/pdf`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Baixar PDF"
                      >
                        <Download className="h-4 w-4" />
                      </a>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>
              Pagina {page} de {totalPages} · {total} registro(s)
            </span>
            <div className="flex gap-2">
              <Link
                href={page > 1 ? pageHref(page - 1) : "#"}
                aria-disabled={page <= 1}
                className={cn(
                  "rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium",
                  page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50",
                )}
              >
                Anterior
              </Link>
              <Link
                href={page < totalPages ? pageHref(page + 1) : "#"}
                aria-disabled={page >= totalPages}
                className={cn(
                  "rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium",
                  page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-slate-50",
                )}
              >
                Proxima
              </Link>
            </div>
          </div>
        </TableContainer>
      )}

      <Drawer
        open={detailOpen && Boolean(detail)}
        onClose={() => setDetailOpen(false)}
        title={detail ? `Cobranca · NF ${detail.nf_text}` : "Cobranca"}
        description={
          detail
            ? `${chargeTypeLabel(detail.type)} · ${detail.client_name || "Cliente nao informado"} · ${
                CHARGE_STATUS_LABELS[detail.status] ?? detail.status
              }`
            : undefined
        }
        widthClassName="max-w-3xl"
        footer={
          detail ? (
            <div className="flex flex-wrap items-center justify-start gap-2">
              <div className="flex gap-2">
                {detail.status === "falta_cobrar" && (
                  <Button
                    size="sm"
                    variant="subtle"
                    loading={actionLoading}
                    onClick={() =>
                      patchCharge(detail, { status: "aprovado", issued: false }, "Cobranca aprovada")
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" /> Aprovar
                  </Button>
                )}
                {detail.status === "aprovado" && !detail.issued && (
                  <Button
                    size="sm"
                    loading={actionLoading}
                    onClick={() => setConfirmIssue(true)}
                  >
                    <Send className="h-4 w-4" /> Marcar como emitida
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(detail);
                    setConfirmDelete(true);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50"
                  title="Excluir cobranca"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Excluir
                </button>
                <a
                  href={`/api/charges/${detail.id}/pdf`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </a>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setFormInitial(detail);
                    setFormOpen(true);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {detailLoading || !detail ? (
          <Spinner />
        ) : (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Valor</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {formatCents(detail.total_cents)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Com ICMS</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {formatCents(detail.total_with_icms_cents)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Status</p>
                <div className="mt-1">
                  <ChargeStatusBadge status={detail.status} issued={detail.issued} />
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Ticket</p>
                <p className="mt-1 truncate text-xs text-slate-700" title={detail.ticket_text}>
                  {detail.ticket_text}
                </p>
              </div>
            </div>

            {detail.vehicle && (
              <p className="text-xs text-slate-500">
                Veiculo identificado: <span className="font-medium">{detail.vehicle}</span>
                {detail.storage_days !== null && (
                  <> · Armazenagem: <span className="font-medium">{detail.storage_days} dias</span></>
                )}
              </p>
            )}

            <div className="flex gap-1 border-b border-slate-200">
              {(
                [
                  ["mensagens", "Mensagens"],
                  ["rateio", `Rateio (${detail.charge_nhbs?.length ?? 0})`],
                  ["historico", "Historico"],
                ] as Array<[DetailTab, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDetailTab(key)}
                  className={cn(
                    "border-b-2 px-3 py-2 text-xs font-medium transition-colors",
                    detailTab === key
                      ? "border-brand-600 text-brand-700"
                      : "border-transparent text-slate-500 hover:text-slate-700",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {detailTab === "mensagens" && messages && (
              <div className="space-y-4">
                {messages.collection && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Cobranca (coluna J)
                      </p>
                      <CopyButton value={messages.collection} />
                    </div>
                    <p className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                      {messages.collection}
                    </p>
                  </div>
                )}

                {messages.issuance.length > 0 && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Emissao sem valor (coluna K)
                      </p>
                      <CopyButton value={detail.issuance_messages} />
                    </div>
                    <div className="space-y-2">
                      {messages.issuance.map((block, index) => (
                        <p
                          key={index}
                          className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700"
                        >
                          {block}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {messages.issuanceValues.length > 0 && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Emissao com valor (coluna L)
                      </p>
                      <CopyButton value={detail.issuance_with_value_messages} />
                    </div>
                    <div className="space-y-2">
                      {messages.issuanceValues.map((block, index) => (
                        <p
                          key={index}
                          className="whitespace-pre-wrap rounded-lg border border-brand-100 bg-brand-50/30 p-3 text-xs leading-relaxed text-slate-700"
                        >
                          {block}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {!messages.collection && messages.issuance.length === 0 && (
                  <p className="text-xs text-slate-500">Nenhuma mensagem gerada.</p>
                )}
              </div>
            )}

            {detailTab === "rateio" && (
              <div>
                {(detail.charge_nhbs ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">Nenhum NHB associado.</p>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-slate-200">
                    <Table>
                      <THead>
                        <TR>
                          <TH>NHB</TH>
                          <TH>Ticket</TH>
                          <TH className="text-right">Valor rateado</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {[...(detail.charge_nhbs ?? [])]
                          .sort((a, b) => a.position - b.position)
                          .map((item) => (
                            <TR key={item.id}>
                              <TD className="font-mono text-xs">{item.nhb_code}</TD>
                              <TD className="text-xs">{item.ticket_text || "—"}</TD>
                              <TD className="text-right font-medium">
                                {formatCents(item.allocated_cents)}
                              </TD>
                            </TR>
                          ))}
                      </TBody>
                    </Table>
                  </div>
                )}
              </div>
            )}

            {detailTab === "historico" && (
              <div className="space-y-3">
                {events.length === 0 && (
                  <p className="text-xs text-slate-500">Nenhum evento registrado.</p>
                )}
                {events.map((event) => (
                  <div key={event.id} className="flex gap-3">
                    <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                      <History className="h-3 w-3" />
                    </div>
                    <div>
                      <p className="text-xs font-medium capitalize text-slate-800">
                        {event.action.replace(/_/g, " ")}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDateTimeBR(event.created_at)} · {relativeTime(event.created_at)}
                      </p>
                      {event.action === "atualizada" &&
                        Array.isArray((event.details as { changed_fields?: string[] }).changed_fields) &&
                        (event.details as { changed_fields?: string[] }).changed_fields!.length > 0 && (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Campos:{" "}
                            {(event.details as { changed_fields: string[] }).changed_fields.join(", ")}
                          </p>
                        )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <Badge variant="neutral">Criada {formatDateTimeBR(detail.created_at)}</Badge>
              {detail.issued_at && (
                <Badge variant="blue">Emitida {formatDateTimeBR(detail.issued_at)}</Badge>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmIssue}
        title="Marcar cobranca como emitida?"
        description="Esta acao registra a emissao no historico. As mensagens geradas continuam disponiveis para consulta e PDF."
        confirmLabel="Marcar como emitida"
        loading={actionLoading}
        onConfirm={() => {
          if (!detail) return;
          patchCharge(detail, { issued: true }, "Cobranca marcada como emitida");
        }}
        onClose={() => setConfirmIssue(false)}
      />

      <ConfirmDialog
        open={confirmDelete && Boolean(deleteTarget)}
        title="Excluir cobranca?"
        description={
          deleteTarget
            ? `Esta acao remove permanentemente a cobranca "${deleteTarget.nf_text}" e todos os seus eventos e rateios.`
            : ""
        }
        confirmLabel="Excluir"
        loading={actionLoading}
        tone="danger"
        onConfirm={confirmDeleteCharge}
        onClose={() => { setConfirmDelete(false); setDeleteTarget(null); }}
      />

      <ChargeForm
        open={formOpen}
        initial={formInitial}
        icmsBasisPoints={icmsBasisPoints}
        palletUnitCents={palletUnitCents}
        onClose={() => setFormOpen(false)}
        onSaved={(savedCharge) => {
          if (savedCharge) {
            if (formInitial) {
              updateLocalCharge(savedCharge);
            } else {
              setCharges((prev) => [savedCharge, ...prev]);
              setTotal((t) => t + 1);
            }
          }
          setFormOpen(false);
        }}
        onDelete={() => {
          setFormOpen(false);
          if (formInitial) {
            setDeleteTarget(formInitial);
            setConfirmDelete(true);
          }
        }}
      />
    </>
  );
}
