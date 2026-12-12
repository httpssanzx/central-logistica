"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Mail,
  Plus,
  Search,
  Trash2,
  UserPlus,
  XCircle,
  Pencil,
  ChevronDown,
  ChevronUp,
  ListChecks,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea, Checkbox } from "@/components/ui/input";
import { Drawer } from "@/components/ui/drawer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CopyButton } from "@/components/ui/copy-button";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import {
  lookupRecipients,
  normalizeEmailList,
  normalizeSigla,
  normalizeEmail,
  isValidEmail,
  type RecipientRow,
} from "@/lib/core/emails";
import { cn } from "@/lib/utils";
import type { BoSiglaRow, BoRecipientRow } from "@/lib/types";

interface EmailsWorkspaceProps {
  siglas: BoSiglaRow[];
}

export function EmailsWorkspace({ siglas }: EmailsWorkspaceProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [query, setQuery] = React.useState("");
  const [lookup, setLookup] = React.useState("");
  const [lookupResult, setLookupResult] = React.useState<{
    sigla: string;
    known: boolean;
    emails: string[];
  } | null>(null);

  const [batchInput, setBatchInput] = React.useState("");
  const [batchResult, setBatchResult] = React.useState<{
    totalEmails: number;
    emails: string[];
    unknown: string[];
    invalidEmails: string[];
  } | null>(null);

  const [normalizeInput, setNormalizeInput] = React.useState("");
  const [normalizeResult, setNormalizeResult] = React.useState<ReturnType<
    typeof normalizeEmailList
  > | null>(null);

  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [siglaDrawerOpen, setSiglaDrawerOpen] = React.useState(false);
  const [editSigla, setEditSigla] = React.useState<BoSiglaRow | null>(null);
  const [siglaName, setSiglaName] = React.useState("");
  const [siglaDescription, setSiglaDescription] = React.useState("");
  const [siglaActive, setSiglaActive] = React.useState(true);
  const [savingSigla, setSavingSigla] = React.useState(false);

  const [newEmail, setNewEmail] = React.useState("");
  const [newName, setNewName] = React.useState("");
  const [addingRecipient, setAddingRecipient] = React.useState(false);

  const [deleteSigla, setDeleteSigla] = React.useState<BoSiglaRow | null>(null);
  const [deleteRecipient, setDeleteRecipient] = React.useState<BoRecipientRow | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const filtered = React.useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return siglas;
    return siglas.filter(
      (sigla) =>
        sigla.sigla.toLowerCase().includes(term) ||
        sigla.description.toLowerCase().includes(term) ||
        (sigla.bo_recipients ?? []).some((recipient) =>
          recipient.email.toLowerCase().includes(term),
        ),
    );
  }, [siglas, query]);

  function runLookup() {
    const target = normalizeSigla(lookup);
    if (!target) return;
    const rows: RecipientRow[] = siglas.flatMap((sigla) =>
      (sigla.bo_recipients ?? []).map((recipient) => ({
        id: recipient.id,
        sigla: sigla.sigla,
        email: recipient.email,
        name: recipient.name,
        active: recipient.active && sigla.active,
      })),
    );
    const result = lookupRecipients(target, rows);
    setLookupResult({
      sigla: target,
      known: result.known,
      emails: result.recipients.map((item) => item.email),
    });
  }

  function runBatchLookup() {
    const inputs = batchInput
      .split(/[,\n]+/)
      .map((s) => normalizeSigla(s))
      .filter(Boolean);

    if (inputs.length === 0) return;

    const rows: RecipientRow[] = siglas.flatMap((sigla) =>
      (sigla.bo_recipients ?? []).map((recipient) => ({
        id: recipient.id,
        sigla: sigla.sigla,
        email: recipient.email,
        name: recipient.name,
        active: recipient.active && sigla.active,
      })),
    );

    const seen = new Map<string, string>();
    const emails: string[] = [];
    const unknown: string[] = [];
    const invalidEmails: string[] = [];

    for (const raw of inputs) {
      const result = lookupRecipients(raw, rows);
      if (!result.known) {
        unknown.push(raw);
        continue;
      }
      for (const recipient of result.recipients) {
        const email = normalizeEmail(recipient.email);
        if (!isValidEmail(email)) {
          invalidEmails.push(`${raw} → ${email}`);
          continue;
        }
        if (!seen.has(email)) {
          seen.set(email, raw);
          emails.push(email);
        }
      }
    }

    setBatchResult({ totalEmails: emails.length, emails, unknown, invalidEmails });
  }

  function openNewSigla() {
    setEditSigla(null);
    setSiglaName(lookupResult && !lookupResult.known ? lookupResult.sigla : "");
    setSiglaDescription("");
    setSiglaActive(true);
    setSiglaDrawerOpen(true);
  }

  function openEditSigla(sigla: BoSiglaRow) {
    setEditSigla(sigla);
    setSiglaName(sigla.sigla);
    setSiglaDescription(sigla.description);
    setSiglaActive(sigla.active);
    setSiglaDrawerOpen(true);
  }

  async function saveSigla(event: React.FormEvent) {
    event.preventDefault();
    if (!normalizeSigla(siglaName)) {
      toast({ tone: "error", title: "Informe uma sigla válida." });
      return;
    }
    setSavingSigla(true);
    try {
      const response = await fetch(
        editSigla ? `/api/emails/siglas/${editSigla.id}` : "/api/emails/siglas",
        {
          method: editSigla ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sigla: siglaName,
            description: siglaDescription,
            ...(editSigla ? { active: siglaActive } : {}),
          }),
        },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao salvar sigla.");
      toast({ tone: "success", title: editSigla ? "Sigla atualizada" : "Sigla cadastrada" });
      setSiglaDrawerOpen(false);
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível salvar",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSavingSigla(false);
    }
  }

  async function addRecipient(event: React.FormEvent, sigla: BoSiglaRow) {
    event.preventDefault();
    if (!newEmail.trim()) return;
    setAddingRecipient(true);
    try {
      const response = await fetch("/api/emails/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siglaId: sigla.id,
          email: newEmail,
          name: newName,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao adicionar e-mail.");
      toast({ tone: "success", title: "Destinatário adicionado" });
      setNewEmail("");
      setNewName("");
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "E-mail não adicionado",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setAddingRecipient(false);
    }
  }

  async function confirmDeleteSigla() {
    if (!deleteSigla) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/emails/siglas/${deleteSigla.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao excluir.");
      toast({ tone: "success", title: "Sigla excluída" });
      setDeleteSigla(null);
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível excluir",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setDeleting(false);
    }
  }

  async function confirmDeleteRecipient() {
    if (!deleteRecipient) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/emails/recipients/${deleteRecipient.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao excluir.");
      toast({ tone: "success", title: "Destinatário removido" });
      setDeleteRecipient(null);
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível remover",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <Mail className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Consulta por sigla</p>
              <p className="text-[11px] text-slate-500">
                Localize os destinatários de um B.O. sem procurar manualmente.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Input
              value={lookup}
              onChange={(e) => setLookup(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runLookup();
                }
              }}
              placeholder="Ex.: SP, RJ, OP ESPECIAL"
            />
            <Button type="button" onClick={runLookup}>
              Consultar
            </Button>
          </div>

          {lookupResult && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              {lookupResult.known ? (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Sigla {lookupResult.sigla}
                    </p>
                    <CopyButton value={lookupResult.emails.join(", ")} label="Copiar todos" />
                  </div>
                  {lookupResult.emails.length === 0 ? (
                    <p className="text-xs text-amber-700">
                      Nenhum destinatário ativo. Cadastre um e-mail para esta sigla.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {lookupResult.emails.map((email) => (
                        <span
                          key={email}
                          className="rounded-md bg-white px-2 py-1 font-mono text-[11px] text-slate-700 shadow-sm"
                        >
                          {email}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-2 text-xs text-amber-700">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    Sigla desconhecida. Nenhum destinatário foi inventado.
                    <button
                      type="button"
                      onClick={openNewSigla}
                      className="ml-1 font-medium underline"
                    >
                      Cadastrar sigla {lookupResult.sigla}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-5 shadow-card ring-1 ring-brand-100">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-100 text-brand-700">
              <ListChecks className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Consulta em lote</p>
              <p className="text-[11px] text-slate-500">
                Digite várias siglas separadas por vírgula e receba todos os e-mails de uma vez.
              </p>
            </div>
          </div>
          <Textarea
            value={batchInput}
            onChange={(e) => {
              setBatchInput(e.target.value);
              setBatchResult(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                runBatchLookup();
              }
            }}
            placeholder="NHB, SC1, RS2, CHA, JBA"
            className="min-h-[60px] font-mono text-xs"
          />
          <div className="mt-2 flex items-center gap-2">
            <Button type="button" onClick={runBatchLookup}>
              <ListChecks className="h-3.5 w-3.5" /> Buscar todas
            </Button>
            {batchResult && batchResult.emails.length > 0 && (
              <CopyButton value={batchResult.emails.join(", ")} label="Copiar todos" />
            )}
          </div>
          {batchResult && (
            <div className="mt-3 space-y-1.5 text-[11px]">
              {batchResult.totalEmails > 0 && (
                <p className="rounded-md bg-emerald-50 px-2 py-1.5 text-emerald-800">
                  <span className="font-semibold">{batchResult.totalEmails}</span> e-mail(s)
                  encontrado(s): {batchResult.emails.join(", ")}
                </p>
              )}
              {batchResult.unknown.length > 0 && (
                <p className="rounded-md bg-amber-50 px-2 py-1.5 text-amber-700">
                  Siglas não encontradas: {batchResult.unknown.join(", ")}
                </p>
              )}
              {batchResult.invalidEmails.length > 0 && (
                <p className="rounded-md bg-red-50 px-2 py-1.5 text-red-700">
                  E-mails inválidos: {batchResult.invalidEmails.join(", ")}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <p className="text-sm font-semibold text-slate-900">Normalizar endereços</p>
          <p className="mb-3 text-[11px] text-slate-500">
            Cole uma lista de e-mails para remover espaços, padronizar a caixa e identificar
            inválidos ou duplicados.
          </p>
          <Textarea
            value={normalizeInput}
            onChange={(e) => {
              setNormalizeInput(e.target.value);
              setNormalizeResult(null);
            }}
            placeholder="a@empresa.com, B@Empresa.com; invalido@"
            className="min-h-[74px] font-mono text-xs"
          />
          <div className="mt-2 flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setNormalizeResult(normalizeEmailList(normalizeInput))}
            >
              Normalizar
            </Button>
            {normalizeResult && normalizeResult.valid.length > 0 && (
              <CopyButton value={normalizeResult.valid.join(", ")} label="Copiar válidos" />
            )}
          </div>
          {normalizeResult && (
            <div className="mt-3 space-y-1.5 text-[11px]">
              <p className="rounded-md bg-emerald-50 px-2 py-1.5 text-emerald-800">
                <span className="font-semibold">{normalizeResult.valid.length}</span> válido(s):{" "}
                {normalizeResult.valid.join(", ") || "—"}
              </p>
              {normalizeResult.invalid.length > 0 && (
                <p className="rounded-md bg-red-50 px-2 py-1.5 text-red-700">
                  Inválidos: {normalizeResult.invalid.join(", ")}
                </p>
              )}
              {normalizeResult.duplicates.length > 0 && (
                <p className="rounded-md bg-amber-50 px-2 py-1.5 text-amber-700">
                  Duplicados removidos: {normalizeResult.duplicates.join(", ")}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar siglas ou destinatários..."
            className="pl-9"
          />
        </div>
        <Button type="button" onClick={openNewSigla}>
          <Plus className="h-4 w-4" /> Nova sigla
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
        <div className="grid grid-cols-[110px_1fr_100px_100px_40px] items-center gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          <span>Sigla</span>
          <span>Descrição / destinatários</span>
          <span>Contatos</span>
          <span>Status</span>
          <span />
        </div>
        {filtered.length === 0 && (
          <p className="px-4 py-10 text-center text-xs text-slate-500">
            Nenhuma sigla encontrada. Cadastre a primeira para começar.
          </p>
        )}
        {filtered.map((sigla) => {
          const recipients = sigla.bo_recipients ?? [];
          const isOpen = expanded === sigla.id;
          return (
            <div key={sigla.id} className="border-b border-slate-100 last:border-0">
              <div className="grid grid-cols-[110px_1fr_100px_100px_40px] items-center gap-3 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : sigla.id)}
                  className="flex items-center gap-1.5 text-left"
                >
                  <Badge variant="brand" className="font-mono">
                    {sigla.sigla}
                  </Badge>
                  {isOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="truncate text-xs text-slate-700">
                    {sigla.description || "Sem descrição"}
                  </p>
                  <p className="truncate text-[10px] text-slate-400">
                    {recipients.map((r) => r.email).join(", ") || "Sem destinatários"}
                  </p>
                </div>
                <span className="text-xs text-slate-500">{recipients.length}</span>
                <Badge variant={sigla.active ? "green" : "neutral"}>
                  {sigla.active ? "Ativa" : "Inativa"}
                </Badge>
                <div className="flex justify-end gap-0.5">
                  <button
                    type="button"
                    onClick={() => openEditSigla(sigla)}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    title="Editar sigla"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteSigla(sigla)}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Excluir sigla"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Destinatários desta sigla
                    </p>
                    {recipients.length > 0 && (
                      <CopyButton
                        value={recipients.map((r) => r.email).join(", ")}
                        label="Copiar lista"
                      />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {recipients.map((recipient) => (
                      <div
                        key={recipient.id}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2",
                          !recipient.active && "opacity-60",
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs text-slate-700">
                            {recipient.email}
                          </p>
                          {recipient.name && (
                            <p className="text-[10px] text-slate-400">{recipient.name}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {!recipient.active && <Badge variant="neutral">Inativo</Badge>}
                          <button
                            type="button"
                            onClick={() => setDeleteRecipient(recipient)}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Remover"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {recipients.length === 0 && (
                      <p className="text-xs text-slate-500">Nenhum e-mail cadastrado.</p>
                    )}
                  </div>

                  <form
                    onSubmit={(event) => addRecipient(event, sigla)}
                    className="mt-3 grid gap-2 sm:grid-cols-[1.4fr_1fr_auto]"
                  >
                    <Input
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="novo@empresa.com.br"
                      type="email"
                    />
                    <Input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Nome (opcional)"
                    />
                    <Button type="submit" variant="secondary" loading={addingRecipient}>
                      <UserPlus className="h-3.5 w-3.5" /> Adicionar
                    </Button>
                  </form>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Drawer
        open={siglaDrawerOpen}
        onClose={() => setSiglaDrawerOpen(false)}
        title={editSigla ? "Editar sigla" : "Nova sigla"}
        description="Siglas identificam os destinatários dos e-mails de B.O."
        widthClassName="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSiglaDrawerOpen(false)} disabled={savingSigla}>
              Cancelar
            </Button>
            <Button type="submit" form="sigla-form" loading={savingSigla}>
              Salvar
            </Button>
          </div>
        }
      >
        <form id="sigla-form" onSubmit={saveSigla} className="space-y-4">
          <div>
            <Label htmlFor="sigla">Sigla *</Label>
            <Input
              id="sigla"
              value={siglaName}
              onChange={(e) => setSiglaName(e.target.value.toUpperCase())}
              placeholder="Ex.: SP"
            />
          </div>
          <div>
            <Label htmlFor="sigla-description">Descrição</Label>
            <Textarea
              id="sigla-description"
              value={siglaDescription}
              onChange={(e) => setSiglaDescription(e.target.value)}
              placeholder="Ex.: Operação São Paulo"
              className="min-h-[72px]"
            />
          </div>
          {editSigla && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <Checkbox
                checked={siglaActive}
                onChange={(e) => setSiglaActive(e.target.checked)}
              />
              Sigla ativa
            </label>
          )}
        </form>
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteSigla)}
        title="Excluir sigla?"
        description={`A sigla ${deleteSigla?.sigla ?? ""} e todos os destinatários vinculados serão removidos.`}
        confirmLabel="Excluir"
        tone="danger"
        loading={deleting}
        onConfirm={confirmDeleteSigla}
        onClose={() => setDeleteSigla(null)}
      />
      <ConfirmDialog
        open={Boolean(deleteRecipient)}
        title="Remover destinatário?"
        description={`O e-mail ${deleteRecipient?.email ?? ""} será desvinculado desta sigla.`}
        confirmLabel="Remover"
        tone="danger"
        loading={deleting}
        onConfirm={confirmDeleteRecipient}
        onClose={() => setDeleteRecipient(null)}
      />
    </>
  );
}
