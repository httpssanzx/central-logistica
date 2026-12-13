import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileWarning, History, ExternalLink, FileText } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NfdStatusBadge, SegmentBadge } from "@/components/status-badge";
import { NfdDetailActions } from "@/components/nfds/nfd-detail-actions";
import { NfdReviewForm } from "@/components/nfds/nfd-review-form";
import { NfdCustomFields } from "@/components/nfds/nfd-custom-fields";
import { formatCents } from "@/lib/core/money";
import { formatDateBR, formatDateTimeBR } from "@/lib/utils";
import type { NfdEventRow, NfdRow } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function NfdDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const { data } = await supabase
    .from("nfds")
    .select("*, document:documents(*)")
    .eq("id", id)
    .maybeSingle();

  if (!data) notFound();
  const nfd = data as unknown as NfdRow;

  const { data: events } = await supabase
    .from("nfd_processing_events")
    .select("*")
    .eq("nfd_id", id)
    .order("created_at", { ascending: false })
    .limit(50);

  const fileId = nfd.document?.storage_path ?? null;

  return (
    <>
      <div className="mb-5">
        <Link
          href="/nfds"
          className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Voltar para NFDs
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <NfdStatusBadge status={nfd.status} />
              <SegmentBadge segment={nfd.segment} />
              {nfd.duplicate_of && (
                <Link
                  href={`/nfds/${nfd.duplicate_of}`}
                  className="text-[11px] font-medium text-violet-700 hover:underline"
                >
                  Ver NFD original
                </Link>
              )}
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {nfd.nfd_number ? `NFD ${nfd.nfd_number}` : "NFD sem número"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {nfd.document?.name ?? "Documento não vinculado"}
            </p>
          </div>
          <NfdDetailActions nfdId={nfd.id} storagePath={fileId} />
        </div>
      </div>

      {nfd.status === "revisao" && nfd.review_notes && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="text-xs font-semibold text-amber-800">Revisão necessária</p>
            <p className="mt-0.5 text-xs leading-relaxed text-amber-700">{nfd.review_notes}</p>
          </div>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_1.15fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Dados extraídos</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                <Field label="Número" value={nfd.nfd_number || "—"} />
                <Field label="Data de emissão" value={formatDateBR(nfd.issue_date)} />
                <Field
                  label="Valor"
                  value={nfd.value_cents !== null ? formatCents(nfd.value_cents) : "—"}
                />
                <Field label="UF" value={nfd.uf || "—"} />
                <Field label="NFO" value={nfd.nfo_number || "—"} />
                <Field label="Cliente" value={nfd.client_name || "—"} className="col-span-2" />
                <Field label="Ocorrência" value={nfd.occurrence || "—"} className="col-span-2" />
                <Field
                  label="Fonte da extração"
                  value={
                    nfd.extraction_source === "ocr_drive"
                      ? "OCR via Drive"
                      : nfd.extraction_source === "conversao_drive"
                        ? "Conversão via Drive"
                        : nfd.extraction_source === "texto"
                          ? "Texto do PDF"
                          : "Manual / não processado"
                  }
                />
                <Field label="Processado em" value={formatDateTimeBR(nfd.processed_at)} />
              </dl>
            </CardContent>
          </Card>

          <NfdCustomFields
            nfdId={nfd.id}
            customStatus={nfd.custom_status}
            notes={nfd.notes}
          />

          <Card>
            <CardHeader>
              <CardTitle>Revisão manual</CardTitle>
              <FileText className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              <NfdReviewForm nfd={nfd} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Histórico de processamento</CardTitle>
              <History className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              {(events ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">Nenhum evento registrado.</p>
              ) : (
                <ol className="space-y-4">
                  {(events as NfdEventRow[]).map((event) => (
                    <li key={event.id} className="relative flex gap-3 pl-1">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-300" />
                      <div>
                        <p className="text-xs font-medium text-slate-800">
                          {event.status.replace(/_/g, " ")}
                        </p>
                        {event.message && (
                          <p className="text-[11px] leading-relaxed text-slate-500">
                            {event.message}
                          </p>
                        )}
                        <p className="text-[10px] text-slate-400">
                          {formatDateTimeBR(event.created_at)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="self-start xl:sticky xl:top-20">
          <CardHeader>
            <CardTitle>PDF original</CardTitle>
            {fileId && (
              <a
                href={`/api/storage/download/${encodeURIComponent(fileId)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:underline"
              >
                Abrir <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </CardHeader>
          <CardContent className="p-3 pt-0">
            {fileId ? (
              <iframe
                key={fileId}
                src={`/api/storage/download/${encodeURIComponent(fileId)}`}
                title={`PDF ${nfd.document?.name ?? ""}`}
                className="h-[72vh] w-full rounded-lg border border-slate-200 bg-slate-50"
              />
            ) : (
              <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
                Documento indisponível.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Field({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <dt className="text-[10px] uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-slate-800">{value}</dd>
    </div>
  );
}
