"use client";

import * as React from "react";
import { Check, ChevronDown, Pen } from "lucide-react";
import { useToast } from "@/components/ui/toast";

const STATUSES = [
  { value: "", label: "Nenhum" },
  { value: "resolvido", label: "Resolvido" },
  { value: "pendente", label: "Pendente" },
  { value: "em_buscas", label: "Em buscas" },
  { value: "separado_devolucao", label: "Separado para devolução" },
];

export function NfdCustomFields({
  nfdId,
  customStatus,
  notes,
}: {
  nfdId: string;
  customStatus: string | null;
  notes: string | null;
}) {
  const [status, setStatus] = React.useState(customStatus ?? "");
  const [noteText, setNoteText] = React.useState(notes ?? "");
  const [saving, setSaving] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const { toast } = useToast();

  async function save() {
    setSaving(true);
    try {
      const res = await fetch(`/api/nfds/${nfdId}/custom`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ custom_status: status || null, notes: noteText || null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Falha ao salvar.");
      }
      toast({
        tone: "success",
        title: "Status salvo",
        description: status
          ? `Status atualizado para "${STATUSES.find((s) => s.value === status)?.label}".`
          : "Status removido com sucesso.",
      });
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível salvar",
        description: error instanceof Error ? error.message : "Tente novamente.",
      });
      // revert on error
      setStatus(customStatus ?? "");
      setNoteText(notes ?? "");
    } finally {
      setSaving(false);
      setEditing(false);
    }
  }

  const currentLabel = STATUSES.find((s) => s.value === status)?.label ?? "Nenhum";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">Status e observações</h3>
        {!editing && (
          <button
            onClick={() => setEditing(true)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title="Editar"
          >
            <Pen className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {editing ? (
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
            <div className="relative">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="flex h-9 w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 pr-8 text-sm text-slate-900"
              >
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Observações</label>
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={3}
              placeholder="Adicione observações sobre esta NFD..."
              className="flex min-h-[80px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setEditing(false);
                setStatus(customStatus ?? "");
                setNoteText(notes ?? "");
              }}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="rounded-lg bg-accent-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-600 disabled:opacity-50"
            >
              {saving ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Status</p>
            {customStatus ? (
              <span className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-medium text-orange-700">
                <Check className="h-3 w-3" />
                {currentLabel}
              </span>
            ) : (
              <p className="mt-1 text-xs text-slate-400">Nenhum status definido</p>
            )}
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Observações</p>
            {notes ? (
              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">{notes}</p>
            ) : (
              <p className="mt-1 text-xs text-slate-400">Nenhuma observação</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
