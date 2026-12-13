import Link from "next/link";
import { FileText, Search } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { TableContainer, Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NfdStatusBadge, SegmentBadge } from "@/components/status-badge";
import { NfdActions } from "@/components/nfds/nfd-actions";
import { NfdDeleteButton } from "@/components/nfds/nfd-delete-button";
import { formatCents } from "@/lib/core/money";
import { formatDateBR } from "@/lib/utils";
import type { NfdRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "NFDs" };

const STATUSES = ["aguardando", "processando", "processado", "revisao", "falhou", "duplicado"];

export default async function NfdsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawQ = typeof params.q === "string" ? params.q : "";
  const q = rawQ.replace(/[,()%]/g, "").trim();
  const status = typeof params.status === "string" && STATUSES.includes(params.status) ? params.status : "all";
  const segment =
    params.segment === "bettanin_superpro" || params.segment === "sanremo_ordene"
      ? params.segment
      : "all";
  const page = Math.max(1, Number.parseInt(String(params.page ?? "1"), 10) || 1);
  const pageSize = 20;

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("nfds")
    .select("*, document:documents(storage_path)", { count: "exact" });

  if (q) {
    query = query.or(
      `nfd_number.ilike.%${q}%,normalized_nfd.ilike.%${q}%,client_name.ilike.%${q}%`,
    );
  }
  if (status !== "all") query = query.eq("status", status);
  if (segment !== "all") query = query.eq("segment", segment);

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));

  return (
    <>
      <PageHeader
        title="NFDs"
        description="Documentos do armazenamento processados automaticamente, com extração e revisão manual."
        actions={<NfdActions />}
      />

      <form className="mb-4 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-card sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input name="q" defaultValue={rawQ} placeholder="Buscar por número, NFO ou cliente..." className="pl-9" />
        </div>
        <Select name="status" defaultValue={status} className="sm:w-44">
          <option value="all">Todos os status</option>
          <option value="aguardando">Aguardando</option>
          <option value="processando">Em processamento</option>
          <option value="processado">Processado</option>
          <option value="revisao">Revisão manual</option>
          <option value="falhou">Falhou</option>
          <option value="duplicado">Duplicado</option>
        </Select>
        <Select name="segment" defaultValue={segment} className="sm:w-48">
          <option value="all">Todos os grupos</option>
          <option value="bettanin_superpro">Bettanin/Superpro</option>
          <option value="sanremo_ordene">Sanremo/Ordene</option>
        </Select>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>

      {error ? (
        <Card className="p-6">
          <p className="text-sm font-medium text-red-700">Não foi possível carregar as NFDs.</p>
          <p className="mt-1 text-xs text-slate-500">{error.message}</p>
        </Card>
      ) : (data ?? []).length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="Nenhuma NFD encontrada"
          description="Envie PDFs pela pagina ou use Sincronizar para importar do armazenamento."
        />
      ) : (
        <TableContainer>
          <Table>
            <THead>
              <TR>
                <TH>NFD</TH>
                <TH>Cliente</TH>
                <TH>Emissão</TH>
                <TH>Valor</TH>
                <TH>UF</TH>
                <TH>NFO</TH>
                <TH>Ocorrência</TH>
                <TH>Grupo</TH>
                <TH>Status</TH>
                <TH>Status customizado</TH>
                <TH className="text-right">Arquivo</TH>
              </TR>
            </THead>
            <TBody>
              {(data as unknown as NfdRow[]).map((nfd) => (
                <TR key={nfd.id}>
                  <TD>
                    <Link href={`/nfds/${nfd.id}`} className="font-medium text-brand-700 hover:underline">
                      {nfd.nfd_number || "Sem número"}
                    </Link>
                  </TD>
                  <TD className="max-w-[240px] truncate text-xs">
                    {nfd.client_name || "—"}
                  </TD>
                  <TD className="whitespace-nowrap text-xs text-slate-500">
                    {formatDateBR(nfd.issue_date)}
                  </TD>
                  <TD className="whitespace-nowrap text-xs">
                    {nfd.value_cents !== null ? formatCents(nfd.value_cents) : "—"}
                  </TD>
                  <TD className="text-xs">{nfd.uf || "—"}</TD>
                  <TD className="text-xs">{nfd.nfo_number || "—"}</TD>
                  <TD className="max-w-[160px] truncate text-xs">{nfd.occurrence || "—"}</TD>
                  <TD><SegmentBadge segment={nfd.segment} /></TD>
                  <TD><NfdStatusBadge status={nfd.status} /></TD>
                  <TD>
                    {nfd.custom_status ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700">
                        {nfd.custom_status.replace(/_/g, " ")}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </TD>
                  <TD className="text-right">
                    {nfd.document?.storage_path ? (
                      <div className="flex justify-end gap-1">
                        <Link
                          href={`/nfds/${nfd.id}`}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Abrir NFD"
                        >
                          <FileText className="h-4 w-4" />
                        </Link>
                        <a
                          href={`/api/storage/download/${encodeURIComponent(nfd.document.storage_path)}?download=1`}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Baixar PDF"
                        >
                          <FileText className="h-4 w-4" />
                        </a>
                        <NfdDeleteButton nfdId={nfd.id} />
                      </div>
                    ) : (
                      <div className="flex justify-end gap-1">
                        <Link
                          href={`/nfds/${nfd.id}`}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Abrir NFD"
                        >
                          <FileText className="h-4 w-4" />
                        </Link>
                        <NfdDeleteButton nfdId={nfd.id} />
                      </div>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>
              Página {page} de {totalPages} · {count ?? 0} registro(s)
            </span>
            <div className="flex gap-2">
              <PageLink page={page - 1} disabled={page <= 1} params={params} label="Anterior" />
              <PageLink page={page + 1} disabled={page >= totalPages} params={params} label="Próxima" />
            </div>
          </div>
        </TableContainer>
      )}
    </>
  );
}

function PageLink({
  page,
  disabled,
  params,
  label,
}: {
  page: number;
  disabled: boolean;
  params: Record<string, string | string[] | undefined>;
  label: string;
}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" && key !== "page") search.set(key, value);
  }
  search.set("page", String(page));
  return (
    <Link
      href={disabled ? "#" : `/nfds?${search.toString()}`}
      className={`rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium ${
        disabled ? "pointer-events-none opacity-40" : "hover:bg-slate-50"
      }`}
    >
      {label}
    </Link>
  );
}
