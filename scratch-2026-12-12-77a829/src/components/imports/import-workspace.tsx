"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  RotateCcw,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { Table, TableContainer, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import {
  IMPORT_FIELDS,
  type ImportField,
  type ImportMapping,
} from "@/lib/server/imports";

interface PreviewRow {
  rowNumber: number;
  raw: Record<string, unknown>;
  status: string;
  errors: Array<{ field?: string; message: string }>;
}

interface PreviewResponse {
  batchId: string;
  headers: string[];
  suggestedMapping: ImportMapping;
  previewRows: PreviewRow[];
  stats: { total: number; valid: number; invalid: number; truncated: boolean };
  warnings: string[];
  error?: string;
}

interface CommitResponse {
  imported?: number;
  duplicates?: number;
  invalid?: number;
  total?: number;
  errors?: Array<{ row: number; message: string }>;
  error?: string;
}

export function ImportWorkspace() {
  const { toast } = useToast();
  const [file, setFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [committing, setCommitting] = React.useState(false);
  const [preview, setPreview] = React.useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = React.useState<ImportMapping | null>(null);
  const [result, setResult] = React.useState<CommitResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function analyze() {
    if (!file) {
      toast({ tone: "error", title: "Selecione um arquivo CSV ou Excel." });
      return;
    }
    setUploading(true);
    setError(null);
    setResult(null);
    setPreview(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/imports/preview", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as PreviewResponse;
      if (!response.ok) throw new Error(data.error ?? "Falha ao analisar o arquivo.");
      setPreview(data);
      setMapping(data.suggestedMapping);
      toast({
        tone: "success",
        title: "Arquivo analisado",
        description: `${data.stats.total} linha(s) encontradas. Revise o mapeamento antes de importar.`,
      });
    } catch (unexpected) {
      const message =
        unexpected instanceof Error ? unexpected.message : "Falha ao analisar arquivo.";
      setError(message);
      toast({ tone: "error", title: "Análise não concluída", description: message });
    } finally {
      setUploading(false);
    }
  }

  async function commit() {
    if (!preview || !mapping) return;
    const missing = IMPORT_FIELDS.filter((field) => field.required && !mapping[field.key]);
    if (missing.length > 0) {
      toast({
        tone: "error",
        title: "Mapeamento incompleto",
        description: `Mapeie: ${missing.map((field) => field.label).join(", ")}.`,
      });
      return;
    }
    setCommitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/imports/${preview.batchId}/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mapping }),
      });
      const data = (await response.json()) as CommitResponse;
      if (!response.ok) throw new Error(data.error ?? "Falha ao importar.");
      setResult(data);
      toast({
        tone: data.invalid || data.duplicates ? "info" : "success",
        title: "Importação concluída",
        description: `${data.imported ?? 0} importada(s), ${data.duplicates ?? 0} duplicada(s), ${
          data.invalid ?? 0
        } inválida(s).`,
      });
    } catch (unexpected) {
      const message =
        unexpected instanceof Error ? unexpected.message : "Falha ao importar.";
      setError(message);
      toast({ tone: "error", title: "Importação não concluída", description: message });
    } finally {
      setCommitting(false);
    }
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setMapping(null);
    setResult(null);
    setError(null);
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-card">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">Selecionar planilha</p>
            <p className="text-[11px] text-slate-500">
              CSV, XLSX ou XLS · até 10 MB · máximo de 1.000 linhas por importação
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-sm text-slate-500 transition-colors hover:border-brand-300 hover:bg-brand-50/30">
            <UploadCloud className="h-4 w-4" />
            <span>{file ? file.name : "Clique para escolher o arquivo"}</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(event) => {
                const selected = event.target.files?.[0] ?? null;
                setFile(selected);
                setPreview(null);
                setMapping(null);
                setResult(null);
                setError(null);
              }}
            />
          </label>
          <Button onClick={analyze} loading={uploading} disabled={!file}>
            Analisar arquivo
          </Button>
        </div>
      </div>

      {preview && mapping && !result && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{preview.stats.total} linha(s)</Badge>
            <Badge variant="green">{preview.stats.valid} válida(s) na prévia</Badge>
            {preview.stats.invalid > 0 && (
              <Badge variant="amber">{preview.stats.invalid} com problema</Badge>
            )}
            {preview.stats.truncated && <Badge variant="red">Importação limitada a 1.000 linhas</Badge>}
          </div>

          {preview.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3">
              {preview.warnings.map((warning) => (
                <p key={warning} className="flex items-start gap-2 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {warning}
                </p>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <p className="mb-1 text-sm font-semibold text-slate-900">Mapeamento de colunas</p>
            <p className="mb-4 text-[11px] text-slate-500">
              Confirme qual coluna do arquivo corresponde a cada campo. A validação final é refeita
              na importação.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {IMPORT_FIELDS.map((field) => (
                <div key={field.key}>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    {field.label}
                    {field.required && <span className="text-red-500"> *</span>}
                  </label>
                  <Select
                    value={mapping[field.key] ?? ""}
                    onChange={(event) =>
                      setMapping((current) =>
                        current
                          ? { ...current, [field.key]: event.target.value || null }
                          : current,
                      )
                    }
                  >
                    <option value="">— não mapear —</option>
                    {preview.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </Select>
                  <p className="mt-1 text-[10px] text-slate-400">{field.hint}</p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold text-slate-900">Prévia das primeiras linhas</p>
            <TableContainer>
              <Table>
                <THead>
                  <TR>
                    <TH>Linha</TH>
                    <TH>Validação</TH>
                    {preview.headers.slice(0, 10).map((header) => (
                      <TH key={header}>{header}</TH>
                    ))}
                  </TR>
                </THead>
                <TBody>
                  {preview.previewRows.map((row) => (
                    <TR key={row.rowNumber}>
                      <TD className="text-xs text-slate-500">{row.rowNumber}</TD>
                      <TD>
                        {row.status === "valid" ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> OK
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-[11px] text-amber-700"
                            title={row.errors.map((error) => error.message).join(" ")}
                          >
                            <AlertTriangle className="h-3 w-3" /> Revisar
                          </span>
                        )}
                      </TD>
                      {preview.headers.slice(0, 10).map((header) => (
                        <TD key={header} className="max-w-[180px] truncate text-xs">
                          {String(row.raw[header] ?? "")}
                        </TD>
                      ))}
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card">
            <p className="text-[11px] text-slate-500">
              Registros inválidos e duplicados não serão importados e aparecerão no relatório.
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={reset} disabled={committing}>
                <RotateCcw className="h-4 w-4" /> Recomeçar
              </Button>
              <Button onClick={commit} loading={committing}>
                Importar registros válidos <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}

      {result && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-card">
          <div className="mb-4 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Relatório de importação</p>
              <p className="text-[11px] text-slate-500">
                O lote foi processado e os registros válidos foram criados.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <ResultCard label="Importadas" value={result.imported ?? 0} tone="green" />
            <ResultCard label="Duplicadas" value={result.duplicates ?? 0} tone="amber" />
            <ResultCard label="Inválidas" value={result.invalid ?? 0} tone="red" />
            <ResultCard label="Total de linhas" value={result.total ?? 0} tone="neutral" />
          </div>

          {(result.errors ?? []).length > 0 && (
            <div className="mt-5">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <XCircle className="h-3.5 w-3.5 text-red-500" /> Linhas não importadas
              </p>
              <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
                <Table>
                  <THead>
                    <TR>
                      <TH className="w-20">Linha</TH>
                      <TH>Motivo</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {(result.errors ?? []).map((item, index) => (
                      <TR key={`${item.row}-${index}`}>
                        <TD className="text-xs text-slate-500">{item.row}</TD>
                        <TD className="text-xs text-slate-700">{item.message}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={reset}>
              <RotateCcw className="h-4 w-4" /> Nova importação
            </Button>
            <Link
              href="/cobrancas"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
            >
              Ver cobranças <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function ResultCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "green" | "amber" | "red" | "neutral";
}) {
  const tones = {
    green: "border-emerald-100 bg-emerald-50 text-emerald-800",
    amber: "border-amber-100 bg-amber-50 text-amber-800",
    red: "border-red-100 bg-red-50 text-red-800",
    neutral: "border-slate-200 bg-slate-50 text-slate-800",
  } as const;
  return (
    <div className={`rounded-lg border px-4 py-3 ${tones[tone]}`}>
      <p className="text-[10px] uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
