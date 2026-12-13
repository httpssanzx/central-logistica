import Link from "next/link";
import { Download, FolderOpen, Search, ExternalLink } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { TableContainer, Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NfdStatusBadge } from "@/components/status-badge";
import { formatDateBR, formatBytes } from "@/lib/utils";
import type { DocumentRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Documentos" };

const CATEGORY_LABELS: Record<string, string> = {
  nfd: "NFD",
  importacao: "Importação",
  comprovante: "Comprovante",
  outro: "Outro",
};

type DocumentWithNfd = DocumentRow & {
  nfds?: Array<{ id: string; nfd_number: string | null; status: string }> | null;
};

export default async function DocumentosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawQ = typeof params.q === "string" ? params.q : "";
  const q = rawQ.replace(/[,()%]/g, "").trim();
  const category = ["nfd", "importacao", "comprovante", "outro"].includes(String(params.category))
    ? String(params.category)
    : "all";
  const page = Math.max(1, Number.parseInt(String(params.page ?? "1"), 10) || 1);
  const pageSize = 25;

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("documents")
    .select("*, nfds(id, nfd_number, status)", { count: "exact" });

  if (q) query = query.ilike("name", `%${q}%`);
  if (category !== "all") query = query.eq("category", category);

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));

  return (
    <>
      <PageHeader
        title="Documentos"
        description="Todos os arquivos vinculados à operação. Os PDFs ficam armazenados no Supabase Storage."
      />

      <form className="mb-4 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-card sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input name="q" defaultValue={rawQ} placeholder="Buscar pelo nome do arquivo..." className="pl-9" />
        </div>
        <Select name="category" defaultValue={category} className="sm:w-44">
          <option value="all">Todos os tipos</option>
          <option value="nfd">NFD</option>
          <option value="importacao">Importação</option>
          <option value="comprovante">Comprovante</option>
          <option value="outro">Outro</option>
        </Select>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>

      {error ? (
        <Card className="p-6">
          <p className="text-sm font-medium text-red-700">Não foi possível carregar os documentos.</p>
          <p className="mt-1 text-xs text-slate-500">{error.message}</p>
        </Card>
      ) : (data ?? []).length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-5 w-5" />}
          title="Nenhum documento encontrado"
          description="Envie PDFs pela página de NFDs ou importe uma planilha para comecar."
        />
      ) : (
        <TableContainer>
          <Table>
            <THead>
              <TR>
                <TH>Arquivo</TH>
                <TH>Tipo</TH>
                <TH>Vínculo</TH>
                <TH>Status</TH>
                <TH>Tamanho</TH>
                <TH>Criado em</TH>
                <TH className="text-right">Ações</TH>
              </TR>
            </THead>
            <TBody>
              {(data as unknown as DocumentWithNfd[]).map((doc) => {
                const nfd = Array.isArray(doc.nfds) ? doc.nfds[0] : null;
                return (
                  <TR key={doc.id}>
                    <TD className="max-w-[360px]">
                      <span className="block truncate font-medium text-slate-800">{doc.name}</span>
                      <span className="block text-[10px] text-slate-400">
                        {doc.folder_kind === "processados" ? "Pasta processados" : doc.folder_kind}
                      </span>
                    </TD>
                    <TD>
                      <Badge variant={doc.category === "nfd" ? "brand" : "neutral"}>
                        {CATEGORY_LABELS[doc.category] ?? doc.category}
                      </Badge>
                    </TD>
                    <TD>
                      {nfd ? (
                        <Link
                          href={`/nfds/${nfd.id}`}
                          className="text-xs font-medium text-brand-700 hover:underline"
                        >
                          NFD {nfd.nfd_number || "s/n"}
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </TD>
                    <TD>
                      {nfd ? (
                        <NfdStatusBadge status={nfd.status} />
                      ) : (
                        <Badge variant="neutral">{doc.status}</Badge>
                      )}
                    </TD>
                    <TD className="whitespace-nowrap text-xs text-slate-500">
                      {formatBytes(doc.size_bytes)}
                    </TD>
                    <TD className="whitespace-nowrap text-xs text-slate-500">
                      {formatDateBR(doc.created_at)}
                    </TD>
                    <TD>
                      {doc.storage_path ? (
                        <div className="flex justify-end gap-1">
                          <a
                            href={`/api/storage/download/${encodeURIComponent(doc.storage_path)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            title="Visualizar"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                          <a
                            href={`/api/storage/download/${encodeURIComponent(doc.storage_path)}?download=1`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            title="Baixar"
                          >
                            <Download className="h-4 w-4" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </TD>
                  </TR>
                );
              })}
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
      href={disabled ? "#" : `/documentos?${search.toString()}`}
      className={`rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium ${
        disabled ? "pointer-events-none opacity-40" : "hover:bg-slate-50"
      }`}
    >
      {label}
    </Link>
  );
}
