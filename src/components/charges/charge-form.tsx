"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Label, Select, Textarea } from "@/components/ui/input";
import { Drawer } from "@/components/ui/drawer";
import { useToast } from "@/components/ui/toast";
import { computeCharge, type ChargeStatus, type ChargeType } from "@/lib/core/charges";
import { formatCents, parseMoneyToCents } from "@/lib/core/money";
import { formatCentsOriginal } from "@/lib/core/money";
import type { ChargeRow } from "@/lib/types";

interface ChargeFormProps {
  open: boolean;
  initial: ChargeRow | null;
  icmsBasisPoints: number;
  palletUnitCents: number;
  onClose: () => void;
  onSaved: (charge?: ChargeRow) => void;
  onDelete?: () => void;
}

interface NhbEntry {
  nhb: string;
  ticketText: string;
}

const TYPES: Array<{ value: ChargeType; label: string }> = [
  { value: "paletizacao", label: "Paletização" },
  { value: "descarga", label: "Descarga" },
  { value: "diaria", label: "Diária" },
  { value: "pernoite", label: "Pernoite" },
  { value: "armazenagem", label: "Armazenagem" },
];

const STATUSES: Array<{ value: ChargeStatus; label: string }> = [
  { value: "falta_cobrar", label: "Falta cobrar" },
  { value: "aprovado", label: "Aprovado" },
  { value: "cancelado", label: "Cancelado" },
];

function toCentsInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function ChargeForm({
  open,
  initial,
  icmsBasisPoints,
  palletUnitCents,
  onClose,
  onSaved,
  onDelete,
}: ChargeFormProps) {
  const { toast } = useToast();
  const [nfText, setNfText] = React.useState("");
  const [clientName, setClientName] = React.useState("");
  const [type, setType] = React.useState<ChargeType>("descarga");
  const [ticketText, setTicketText] = React.useState("");
  const [totalInput, setTotalInput] = React.useState("");
  const [status, setStatus] = React.useState<ChargeStatus>("falta_cobrar");
  const [issued, setIssued] = React.useState(false);
  const [nhbs, setNhbs] = React.useState<NhbEntry[]>([{ nhb: "", ticketText: "" }]);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    if (initial) {
      setNfText(initial.nf_text);
      setClientName(initial.client_name ?? "");
      setType(initial.type);
      setTicketText(initial.ticket_text);
      setTotalInput(toCentsInput(initial.total_cents));
      setStatus(initial.status);
      setIssued(initial.issued);
      const rows = [...(initial.charge_nhbs ?? [])]
        .sort((a, b) => a.position - b.position)
        .map((item) => ({ nhb: item.nhb_code, ticketText: item.ticket_text ?? "" }));
      setNhbs(rows.length > 0 ? rows : [{ nhb: "", ticketText: "" }]);
    } else {
      setNfText("");
      setClientName("");
      setType("descarga");
      setTicketText("");
      setTotalInput("");
      setStatus("falta_cobrar");
      setIssued(false);
      setNhbs([{ nhb: "", ticketText: "" }]);
    }
  }, [open, initial]);

  const totalCents = React.useMemo(() => parseMoneyToCents(totalInput), [totalInput]);

  const preview = React.useMemo(() => {
    if (!nfText.trim() || !ticketText.trim() || totalCents === null || totalCents <= 0) {
      return null;
    }
    try {
      return computeCharge({
        nfText,
        totalCents,
        type,
        ticketText,
        status,
        issued: false,
        nhbs: nhbs.filter((item) => item.nhb.trim()),
        icmsBasisPoints,
        palletUnitCents,
      });
    } catch {
      return null;
    }
  }, [nfText, ticketText, totalCents, type, status, nhbs, icmsBasisPoints, palletUnitCents]);

  function updateNhb(index: number, patch: Partial<NhbEntry>) {
    setNhbs((current) =>
      current.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!nfText.trim()) return setError("Informe ao menos uma NF.");
    if (totalCents === null || totalCents <= 0) return setError("Informe um valor válido.");
    if (!ticketText.trim()) return setError("Informe o ticket ou período.");
    const validNhbs = nhbs.filter((item) => item.nhb.trim());
    if (status === "aprovado" && validNhbs.length === 0) {
      return setError("Para aprovar, associe ao menos um NHB.");
    }

    setSaving(true);
    try {
      const payload = {
        nfText: nfText.trim(),
        clientName: clientName.trim() || null,
        type,
        ticketText: ticketText.trim(),
        totalCents,
        status,
        issued,
        nhbs: validNhbs.map((item) => ({
          nhb: item.nhb.trim(),
          ticketText: item.ticketText.trim() || null,
        })),
      };

      const response = await fetch(
        initial ? `/api/charges/${initial.id}` : "/api/charges",
        {
          method: initial ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      const data = (await response.json()) as { error?: string; charge?: ChargeRow; id?: string };

      if (!response.ok) throw new Error(data.error ?? "Falha ao salvar cobranca.");

      let savedCharge = data.charge;

      if (!savedCharge && data.id) {
        const detailRes = await fetch(`/api/charges/${data.id}`);
        const detailData = (await detailRes.json()) as { charge?: ChargeRow };
        if (detailData.charge) savedCharge = detailData.charge;
      }

      toast({
        tone: "success",
        title: initial ? "Cobranca atualizada" : "Cobranca criada",
        description: initial
          ? "As mensagens e os rateios foram recalculados."
          : "O registro ja esta disponivel na listagem.",
      });
      onSaved(savedCharge);
      onClose();
    } catch (unexpected) {
      const message =
        unexpected instanceof Error ? unexpected.message : "Erro ao salvar cobrança.";
      setError(message);
      toast({ tone: "error", title: "Não foi possível salvar", description: message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={initial ? "Editar cobrança" : "Nova cobrança"}
      description="As mensagens são recalculadas automaticamente com base nas regras da operação."
      widthClassName="max-w-2xl"
      footer={
        <div className="flex items-center justify-start gap-2">
          {initial && onDelete && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={onDelete}
              disabled={saving}
            >
              <Trash2 className="h-4 w-4" /> Excluir
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="charge-form" loading={saving}>
            {initial ? "Salvar alterações" : "Criar cobrança"}
          </Button>
        </div>
      }
    >
      <form id="charge-form" onSubmit={submit} className="space-y-5">
        {error && (
          <div className="rounded-lg border border-red-100 bg-red-50 px-3 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="nfText">NF(s) *</Label>
            <Input
              id="nfText"
              value={nfText}
              onChange={(e) => setNfText(e.target.value)}
              placeholder="Ex.: 1234, 1235"
            />
          </div>
          <div>
            <Label htmlFor="clientName">Cliente</Label>
            <Input
              id="clientName"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Nome do cliente"
            />
          </div>
          <div>
            <Label htmlFor="type">Tipo *</Label>
            <Select
              id="type"
              value={type}
              onChange={(e) => setType(e.target.value as ChargeType)}
            >
              {TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="total">Valor total *</Label>
            <Input
              id="total"
              inputMode="decimal"
              value={totalInput}
              onChange={(e) => setTotalInput(e.target.value)}
              placeholder="0,00"
            />
            {totalCents !== null && totalCents > 0 && (
              <p className="mt-1 text-[11px] text-slate-400">
                {formatCents(totalCents)} + ICMS ={" "}
                {formatCents(
                  totalCents + Math.round((totalCents * icmsBasisPoints) / 10000),
                )}
              </p>
            )}
          </div>
        </div>

        <div>
          <Label htmlFor="ticket">Ticket / período *</Label>
          <Textarea
            id="ticket"
            value={ticketText}
            onChange={(e) => setTicketText(e.target.value)}
            placeholder={
              type === "armazenagem"
                ? "Ex.: 01/03 a 05/03"
                : type === "diaria"
                  ? "Ex.: 10/03 >6h (quando for estadia)"
                  : "Descrição do ticket"
            }
            className="min-h-[64px]"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Para armazenagem, informe o intervalo (DD/MM a DD/MM). Para diária, inclua
            &quot;&gt;6h&quot; quando for estadia.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="status">Status *</Label>
            <Select
              id="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ChargeStatus)}
            >
              {STATUSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <Checkbox
                checked={issued}
                onChange={(e) => setIssued(e.target.checked)}
                disabled={status !== "aprovado"}
              />
              Cobrança já emitida
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-slate-800">NHBs e tickets</p>
              <p className="text-[11px] text-slate-500">
                Cada NHB recebe uma parte do valor. Associe o ticket correspondente.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setNhbs((current) => [...current, { nhb: "", ticketText: "" }])}
            >
              <Plus className="h-3.5 w-3.5" /> Adicionar
            </Button>
          </div>
          <div className="space-y-2 p-4">
            {nhbs.map((item, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Input
                  value={item.nhb}
                  onChange={(e) => updateNhb(index, { nhb: e.target.value })}
                  placeholder={`NHB ${index + 1}`}
                />
                <Input
                  value={item.ticketText}
                  onChange={(e) => updateNhb(index, { ticketText: e.target.value })}
                  placeholder="Ticket deste NHB"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={nhbs.length === 1}
                  onClick={() => setNhbs((current) => current.filter((_, i) => i !== index))}
                  aria-label="Remover NHB"
                  className="text-red-500 hover:bg-red-50 hover:text-red-700 disabled:text-slate-300"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {nhbs.length === 0 && (
              <p className="text-xs text-slate-500">Nenhum NHB associado.</p>
            )}
          </div>
        </div>

        {preview && (
          <div className="space-y-3 rounded-xl border border-brand-100 bg-brand-50/40 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700">
              Prévia das mensagens
            </p>
            <div>
              <p className="mb-1 text-[11px] font-medium text-slate-500">Cobrança</p>
              <p className="whitespace-pre-wrap rounded-lg bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-sm">
                {preview.collectionMessage}
              </p>
            </div>
            {preview.allocations.length > 0 && (
              <div>
                <p className="mb-1 text-[11px] font-medium text-slate-500">
                  Emissão (rateio entre {preview.allocations.length} NHB
                  {preview.allocations.length > 1 ? "s" : ""})
                </p>
                <div className="space-y-1.5">
                  {preview.allocations.map((allocation) => (
                    <p
                      key={allocation.nhb}
                      className="whitespace-pre-wrap rounded-lg bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-sm"
                    >
                      {allocation.messageL}
                    </p>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[10px] text-slate-400">
              Valores de referência: {formatCentsOriginal(preview.totalWithIcmsCents)} com
              ICMS de {icmsBasisPoints / 100}%.
            </p>
          </div>
        )}
      </form>
    </Drawer>
  );
}
