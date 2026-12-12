import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileDown,
  FileText,
  Plus,
  ReceiptText,
  ScanLine,
  Upload,
} from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TableContainer, Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ChargeStatusBadge, NfdStatusBadge } from "@/components/status-badge";
import { formatCents } from "@/lib/core/money";
import { formatDateBR, formatDateTimeBR, relativeTime } from "@/lib/utils";
import type { ActivityLogRow, ChargeRow, NfdRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

function count(query: PromiseLike<{ count: number | null }>): Promise<number> {
  return Promise.resolve(query).then((result) => result.count ?? 0);
}

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, role")
    .eq("id", user?.id ?? "")
    .maybeSingle();

  const [
    faltaCobrar,
    aprovadas,
    emitidas,
    nfdAguardando,
    nfdProcessadas,
    nfdRevisao,
    nfdProcessando,
    nfdFalhas,
    documentos,
    valorPendenteRows,
    recentCharges,
    activities,
    alertNfds,
    failedJobs,
  ] = await Promise.all([
    count(
      supabase.from("charges").select("*", { count: "exact", head: true }).eq("status", "falta_cobrar"),
    ),
    count(
      supabase.from("charges").select("*", { count: "exact", head: true }).eq("status", "aprovado"),
    ),
    count(supabase.from("charges").select("*", { count: "exact", head: true }).eq("issued", true)),
    count(supabase.from("nfds").select("*", { count: "exact", head: true }).eq("status", "aguardando")),
    count(supabase.from("nfds").select("*", { count: "exact", head: true }).eq("status", "processado")),
    count(supabase.from("nfds").select("*", { count: "exact", head: true }).eq("status", "revisao")),
    count(supabase.from("nfds").select("*", { count: "exact", head: true }).eq("status", "processando")),
    count(supabase.from("nfds").select("*", { count: "exact", head: true }).eq("status", "falhou")),
    count(supabase.from("documents").select("*", { count: "exact", head: true })),
    supabase.from("charges").select("total_cents").eq("status", "falta_cobrar").limit(2000),
    supabase
      .from("charges")
      .select("id, nf_text, client_name, total_cents, status, issued, created_at")
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("activity_logs")
      .select("*, profiles(full_name, email)")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("nfds")
      .select("id, nfd_number, client_name, status, updated_at")
      .in("status", ["revisao", "falhou"])
      .order("updated_at", { ascending: false })
      .limit(5),
    supabase
      .from("processing_jobs")
      .select("id, last_error, created_at")
      .eq("status", "failed")
      .order("created_at", { ascending: false })
      .limit(3),
  ]);

  const valorPendente = (valorPendenteRows.data ?? []).reduce(
    (sum, row) => sum + Number((row as { total_cents: number }).total_cents),
    0,
  );

  const firstName = (profile?.full_name || profile?.email || "time").split(/\s+/)[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const alerts = (alertNfds.data ?? []) as Array<{
    id: string;
    nfd_number: string | null;
    client_name: string | null;
    status: string;
    updated_at: string;
  }>;

  return (
    <>
      <div className="mb-6 overflow-hidden rounded-2xl border border-brand-800 bg-gradient-to-br from-brand-800 via-brand-700 to-brand-900 p-6 text-white shadow-card sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">
              {new Intl.DateTimeFormat("pt-BR", {
                weekday: "long",
                day: "2-digit",
                month: "long",
              }).format(new Date())}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">
              {greeting}, {firstName}.
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-white/60">
              {faltaCobrar > 0
                ? `${faltaCobrar} cobrança(s) aguardando ação, somando ${formatCents(valorPendente)}.`
                : "Nenhuma cobrança pendente no momento."}{" "}
              {nfdAguardando > 0
                ? `${nfdAguardando} NFD(s) na fila de processamento.`
                : "A fila de NFDs está em dia."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/cobrancas"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-sm font-medium text-slate-900 transition-colors hover:bg-white/90"
            >
              <Plus className="h-4 w-4" /> Nova cobrança
            </Link>
            <Link
              href="/nfds"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent-500 px-3.5 text-sm font-medium text-white transition-colors hover:bg-accent-600"
            >
              <ScanLine className="h-4 w-4" /> Sincronizar NFDs
            </Link>
          </div>
        </div>
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Falta cobrar"
          value={faltaCobrar}
          hint={`${formatCents(valorPendente)} em aberto`}
          icon={<Clock className="h-4 w-4" />}
          tone="amber"
        />
        <StatCard
          label="Cobranças aprovadas"
          value={aprovadas}
          hint="Prontas para emissão"
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="green"
        />
        <StatCard
          label="Cobranças emitidas"
          value={emitidas}
          hint="Com emissão registrada"
          icon={<FileDown className="h-4 w-4" />}
          tone="blue"
        />
        <StatCard
          label="NFDs aguardando"
          value={nfdAguardando}
          hint={`${nfdProcessadas} processada(s) · ${documentos} documento(s)`}
          icon={<FileText className="h-4 w-4" />}
          tone="brand"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Cobranças recentes</CardTitle>
                <p className="mt-0.5 text-xs text-slate-500">
                  Últimos registros criados no sistema.
                </p>
              </div>
              <Link
                href="/cobrancas"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-400 hover:underline"
              >
                Ver todas <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <CardContent className="p-0">
              {(recentCharges.data ?? []).length === 0 ? (
                <div className="px-5 pb-5">
                  <EmptyState
                    icon={<ReceiptText className="h-5 w-5" />}
                    title="Nenhuma cobrança criada"
                    description="Crie a primeira cobrança ou importe uma planilha existente."
                    action={
                      <Link
                        href="/cobrancas"
                        className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
                      >
                        <Plus className="h-4 w-4" /> Criar cobrança
                      </Link>
                    }
                  />
                </div>
              ) : (
                <TableContainer className="rounded-none border-0 shadow-none">
                  <Table>
                    <THead>
                      <TR>
                        <TH>NF / Cliente</TH>
                        <TH>Status</TH>
                        <TH className="text-right">Valor</TH>
                        <TH>Criada</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {(recentCharges.data as unknown as ChargeRow[]).map((charge) => (
                        <TR key={charge.id}>
                          <TD>
                            <Link
                              href="/cobrancas"
                              className="font-medium text-slate-800 hover:text-brand-700"
                            >
                              {charge.nf_text}
                            </Link>
                            <span className="block text-[11px] text-slate-400">
                              {charge.client_name || "Sem cliente"}
                            </span>
                          </TD>
                          <TD>
                            <ChargeStatusBadge status={charge.status} issued={charge.issued} />
                          </TD>
                          <TD className="text-right text-xs font-medium">
                            {formatCents(charge.total_cents)}
                          </TD>
                          <TD className="whitespace-nowrap text-[11px] text-slate-500">
                            {formatDateBR(charge.created_at)}
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Fluxo de NFDs</CardTitle>
              <Link
                href="/nfds"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:underline"
              >
                Abrir módulo <ArrowUpRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-4">
                <FlowStep label="Aguardando" value={nfdAguardando} tone="neutral" />
                <FlowStep label="Processando" value={nfdProcessando} tone="blue" />
                <FlowStep label="Revisão" value={nfdRevisao} tone="amber" />
                <FlowStep label="Processadas" value={nfdProcessadas} tone="green" />
              </div>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="flex h-full">
                  <div
                    className="bg-emerald-500"
                    style={{
                      width: `${
                        nfdAguardando + nfdProcessadas + nfdRevisao + nfdProcessando + nfdFalhas === 0
                          ? 0
                          : (nfdProcessadas /
                              (nfdAguardando +
                                nfdProcessadas +
                                nfdRevisao +
                                nfdProcessando +
                                nfdFalhas)) *
                            100
                      }%`,
                    }}
                  />
                  <div
                    className="bg-amber-400"
                    style={{
                      width: `${
                        nfdAguardando + nfdProcessadas + nfdRevisao + nfdProcessando + nfdFalhas === 0
                          ? 0
                          : (nfdRevisao /
                              (nfdAguardando +
                                nfdProcessadas +
                                nfdRevisao +
                                nfdProcessando +
                                nfdFalhas)) *
                            100
                      }%`,
                    }}
                  />
                  <div
                    className="bg-red-400"
                    style={{
                      width: `${
                        nfdAguardando + nfdProcessadas + nfdRevisao + nfdProcessando + nfdFalhas === 0
                          ? 0
                          : (nfdFalhas /
                              (nfdAguardando +
                                nfdProcessadas +
                                nfdRevisao +
                                nfdProcessando +
                                nfdFalhas)) *
                            100
                      }%`,
                    }}
                  />
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                {nfdFalhas > 0
                  ? `${nfdFalhas} NFD(s) com falha de processamento — verifique e reprocesse.`
                  : "Nenhuma falha de processamento registrada."}
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Alertas</CardTitle>
              <Badge variant={alerts.length > 0 ? "amber" : "green"}>
                {alerts.length > 0 ? `${alerts.length} pendente(s)` : "Tudo em dia"}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-2">
              {alerts.length === 0 ? (
                <p className="rounded-lg bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700">
                  Nenhuma NFD em revisão ou com falha no momento.
                </p>
              ) : (
                alerts.map((nfd) => (
                  <Link
                    key={nfd.id}
                    href={`/nfds/${nfd.id}`}
                    className="flex items-start gap-2.5 rounded-lg border border-amber-100 bg-amber-50/60 px-3 py-2.5 transition-colors hover:bg-amber-50"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-amber-900">
                        NFD {nfd.nfd_number || "sem número"} ·{" "}
                        {nfd.status === "revisao" ? "revisão manual" : "falhou"}
                      </p>
                      <p className="truncate text-[10px] text-amber-700/80">
                        {nfd.client_name || "Cliente não identificado"} ·{" "}
                        {relativeTime(nfd.updated_at)}
                      </p>
                    </div>
                    <ArrowRight className="mt-0.5 h-3 w-3 text-amber-500" />
                  </Link>
                ))
              )}
              {(failedJobs.data ?? []).length > 0 && (
                <p className="pt-1 text-[11px] text-slate-400">
                  {failedJobs.data?.length} job(s) na fila com falha — veja em Configurações →
                  Processamento.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Últimas atividades</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {(activities.data ?? []).length === 0 && (
                  <p className="text-xs text-slate-500">Nenhuma atividade registrada.</p>
                )}
                {(activities.data as unknown as Array<ActivityLogRow & { profiles?: { full_name: string; email: string } | null }>).map(
                  (activity) => (
                    <div key={activity.id} className="flex gap-2.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                      <div className="min-w-0">
                        <p className="truncate text-xs text-slate-700">
                          <span className="font-medium">
                            {activity.profiles?.full_name || "Sistema"}
                          </span>{" "}
                          · {activity.action.replace(/\./g, " · ")}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {formatDateTimeBR(activity.created_at)} ·{" "}
                          {relativeTime(activity.created_at)}
                        </p>
                      </div>
                    </div>
                  ),
                )}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <QuickLink href="/importacao" icon={<Upload className="h-4 w-4" />} label="Importar planilha" />
            <QuickLink href="/relatorios" icon={<FileDown className="h-4 w-4" />} label="Gerar relatório" />
            <QuickLink href="/emails" icon={<ReceiptText className="h-4 w-4" />} label="Consultar B.O." />
            <QuickLink href="/documentos" icon={<FileText className="h-4 w-4" />} label="Documentos" />
          </div>
        </div>
      </div>
    </>
  );
}

function FlowStep({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "neutral" | "blue" | "amber" | "green";
}) {
  const tones = {
    neutral: "border-slate-200 bg-slate-50 text-slate-700",
    blue: "border-sky-100 bg-sky-50 text-sky-800",
    amber: "border-amber-100 bg-amber-50 text-amber-800",
    green: "border-emerald-100 bg-emerald-50 text-emerald-800",
  } as const;
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${tones[tone]}`}>
      <p className="text-[10px] uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-0.5 text-lg font-semibold">{value}</p>
    </div>
  );
}

function QuickLink({
  href,
  icon,
  label,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-medium text-slate-700 shadow-card transition-colors hover:border-brand-200 hover:bg-brand-50/30"
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        {icon}
      </span>
      {label}
    </Link>
  );
}
