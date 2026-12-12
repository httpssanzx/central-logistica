"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { parseMoneyToCents } from "@/lib/core/money";
import type { NfdRow } from "@/lib/types";

const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
  "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

export function NfdReviewForm({ nfd }: { nfd: NfdRow }) {
  const router = useRouter();
  const { toast } = useToast();
  const [nfdNumber, setNfdNumber] = React.useState(nfd.nfd_number ?? "");
  const [issueDate, setIssueDate] = React.useState(nfd.issue_date ?? "");
  const [valueInput, setValueInput] = React.useState(
    nfd.value_cents !== null ? (nfd.value_cents / 100).toFixed(2).replace(".", ",") : "",
  );
  const [clientName, setClientName] = React.useState(nfd.client_name ?? "");
  const [uf, setUf] = React.useState(nfd.uf ?? "");
  const [nfoNumber, setNfoNumber] = React.useState(nfd.nfo_number ?? "");
  const [occurrence, setOccurrence] = React.useState(nfd.occurrence ?? "");
  const [reviewNotes, setReviewNotes] = React.useState(nfd.review_notes ?? "");
  const [status, setStatus] = React.useState<"revisao" | "processado">(
    nfd.status === "revisao" ? "revisao" : "processado",
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const valueCents = valueInput.trim() ? parseMoneyToCents(valueInput) : null;
    if (valueInput.trim() && (valueCents === null || valueCents < 0)) {
      setError("Valor inválido.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/nfds/${nfd.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nfdNumber: nfdNumber.trim() || null,
          issueDate: issueDate || null,
          valueCents,
          clientName: clientName.trim() || null,
          uf: uf || null,
          nfoNumber: nfoNumber.trim() || null,
          occurrence: occurrence.trim() || null,
          reviewNotes: reviewNotes.trim() || null,
          status,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao salvar revisão.");

      toast({ tone: "success", title: "NFD atualizada", description: "A revisão foi registrada." });
      router.refresh();
    } catch (unexpected) {
      const message =
        unexpected instanceof Error ? unexpected.message : "Erro ao salvar revisão.";
      setError(message);
      toast({ tone: "error", title: "Revisão não salva", description: message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      {error && (
        <div className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="nfdNumber">Número da NFD</Label>
          <Input id="nfdNumber" value={nfdNumber} onChange={(e) => setNfdNumber(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="issueDate">Data de emissão</Label>
          <Input
            id="issueDate"
            type="date"
            value={issueDate ?? ""}
            onChange={(e) => setIssueDate(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="value">Valor</Label>
          <Input
            id="value"
            inputMode="decimal"
            value={valueInput}
            onChange={(e) => setValueInput(e.target.value)}
            placeholder="0,00"
          />
        </div>
        <div>
          <Label htmlFor="uf">UF</Label>
          <Select id="uf" value={uf} onChange={(e) => setUf(e.target.value)}>
            <option value="">—</option>
            {UFS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="client">Cliente</Label>
          <Input
            id="client"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="nfo">NFO</Label>
          <Input
            id="nfo"
            value={nfoNumber}
            onChange={(e) => setNfoNumber(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="status">Status após revisão</Label>
          <Select
            id="status"
            value={status}
            onChange={(e) => setStatus(e.target.value as "revisao" | "processado")}
          >
            <option value="processado">Processado</option>
            <option value="revisao">Continuar em revisão</option>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="occurrence">Ocorrência</Label>
          <Input
            id="occurrence"
            value={occurrence}
            onChange={(e) => setOccurrence(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="notes">Observações da revisão</Label>
          <Textarea
            id="notes"
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            className="min-h-[64px]"
            placeholder="Explique correções ou pendências."
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          <Save className="h-4 w-4" /> Salvar revisão
        </Button>
      </div>
    </form>
  );
}
