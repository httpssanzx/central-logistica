"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FolderCheck,
  FolderPlus,
  ListChecks,
  PlayCircle,
  Plug,
  RefreshCw,
  Save,
  ScrollText,
  Settings2,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TableContainer, Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { parseMoneyToCents, formatCents } from "@/lib/core/money";
import { formatDateTimeBR, relativeTime } from "@/lib/utils";
import type {
  ActivityLogRow,
  JobRow,
  Profile,
} from "@/lib/types";
import type { BusinessSettings } from "@/lib/server/settings";

interface AuthorizedEmail {
  email: string;
  full_name: string;
  role: string;
  created_at: string;
}

interface SettingsWorkspaceProps {
  settings: BusinessSettings;
  profiles: Profile[];
  authorized: AuthorizedEmail[];
  jobs: JobRow[];
  queueCounts: { pending: number; running: number; done: number; failed: number };
  logs: Array<ActivityLogRow & { profiles?: { full_name: string; email: string } | null }>;
  driveConfigured: boolean;
  driveOAuthConnected: boolean;
  workerSecretConfigured: boolean;
}

type Tab = "geral" | "usuarios" | "fila" | "integracoes" | "logs";

const TABS: Array<{ key: Tab; label: string; icon: React.ElementType }> = [
  { key: "geral", label: "Geral", icon: Settings2 },
  { key: "usuarios", label: "Usuários", icon: Users },
  { key: "fila", label: "Processamento", icon: ListChecks },
  { key: "integracoes", label: "Integrações", icon: Plug },
  { key: "logs", label: "Logs", icon: ScrollText },
];

export function SettingsWorkspace({
  settings,
  profiles,
  authorized,
  jobs,
  queueCounts,
  logs,
  driveConfigured,
  driveOAuthConnected,
  workerSecretConfigured,
}: SettingsWorkspaceProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<Tab>("geral");

  const [icms, setIcms] = React.useState((settings.icmsBasisPoints / 100).toFixed(2));
  const [pallet, setPallet] = React.useState((settings.palletUnitCents / 100).toFixed(2).replace(".", ","));
  const [batch, setBatch] = React.useState(String(settings.processingBatchSize));
  const [autoSync, setAutoSync] = React.useState(settings.nfdAutoSync);
  const [savingSettings, setSavingSettings] = React.useState(false);

  const [userEmail, setUserEmail] = React.useState("");
  const [userName, setUserName] = React.useState("");
  const [userRole, setUserRole] = React.useState<"admin" | "member">("member");
  const [userPassword, setUserPassword] = React.useState("");
  const [creatingUser, setCreatingUser] = React.useState(false);

  const [runningQueue, setRunningQueue] = React.useState(false);
  const [updatingUser, setUpdatingUser] = React.useState<string | null>(null);
  const [retryingJob, setRetryingJob] = React.useState<string | null>(null);

  const [health, setHealth] = React.useState<{
    ok: boolean;
    configured: boolean;
    account: { emailAddress?: string; displayName?: string } | null;
    folders: Array<{
      key: string;
      name?: string;
      accessible: boolean;
      canAddChildren?: boolean;
      error?: string;
    }>;
    errors: string[];
  } | null>(null);
  const [healthLoading, setHealthLoading] = React.useState(false);
  const [settingUpDrive, setSettingUpDrive] = React.useState(false);
  const [serviceAccountJson, setServiceAccountJson] = React.useState("");
  const [savingSa, setSavingSa] = React.useState(false);
  const [saStatus, setSaStatus] = React.useState<"idle" | "ok" | "error">("idle");

  async function loadServiceAccount() {
    try {
      const res = await fetch("/api/settings/service-account");
      if (res.ok) {
        const data = await res.json();
        setServiceAccountJson(data.json || "");
      }
    } catch { /* ignore */ }
  }

  async function saveServiceAccount() {
    setSavingSa(true);
    setSaStatus("idle");
    try {
      const res = await fetch("/api/settings/service-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ json: serviceAccountJson }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Falha ao salvar.");
      }
      setSaStatus("ok");
      toast({ tone: "success", title: "Service account salva no banco" });
      router.refresh();
    } catch (error) {
      setSaStatus("error");
      toast({
        tone: "error",
        title: "Nao foi possivel salvar",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSavingSa(false);
    }
  }

  const [logFilter, setLogFilter] = React.useState("");

  async function saveSettings(event: React.FormEvent) {
    event.preventDefault();
    const palletCents = parseMoneyToCents(pallet);
    const icmsNumber = Number(icms.replace(",", "."));
    const batchNumber = Number(batch);

    if (!Number.isFinite(icmsNumber) || icmsNumber < 0 || icmsNumber > 100) {
      toast({ tone: "error", title: "ICMS inválido", description: "Informe um percentual entre 0 e 100." });
      return;
    }
    if (palletCents === null || palletCents <= 0) {
      toast({ tone: "error", title: "Valor do pallet inválido." });
      return;
    }
    if (!Number.isInteger(batchNumber) || batchNumber < 1 || batchNumber > 20) {
      toast({ tone: "error", title: "Lote inválido", description: "Use um valor entre 1 e 20." });
      return;
    }

    setSavingSettings(true);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          icmsBasisPoints: Math.round(icmsNumber * 100),
          palletUnitCents: palletCents,
          processingBatchSize: batchNumber,
          nfdAutoSync: autoSync,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao salvar configurações.");
      toast({ tone: "success", title: "Configurações salvas" });
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível salvar",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function createUser(event: React.FormEvent) {
    event.preventDefault();
    if (!userEmail.trim()) return;
    setCreatingUser(true);
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: userEmail,
          fullName: userName,
          role: userRole,
          password: userPassword || undefined,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        authorizedOnly?: boolean;
        message?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Falha ao criar usuário.");
      toast({
        tone: "success",
        title: data.authorizedOnly ? "E-mail autorizado" : "Usuário liberado",
        description: data.message ?? "O acesso já está ativo.",
      });
      setUserEmail("");
      setUserName("");
      setUserPassword("");
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível liberar o acesso",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setCreatingUser(false);
    }
  }

  async function toggleUser(profile: Profile) {
    setUpdatingUser(profile.id);
    try {
      const response = await fetch(`/api/users/${profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !profile.is_active }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao atualizar usuário.");
      toast({
        tone: "success",
        title: profile.is_active ? "Acesso desativado" : "Acesso reativado",
      });
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível atualizar",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setUpdatingUser(null);
    }
  }

  async function changeRole(profile: Profile) {
    setUpdatingUser(profile.id);
    try {
      const response = await fetch(`/api/users/${profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: profile.role === "admin" ? "member" : "admin" }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao atualizar papel.");
      toast({ tone: "success", title: "Papel atualizado" });
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível atualizar",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setUpdatingUser(null);
    }
  }

  async function runQueue() {
    setRunningQueue(true);
    try {
      const response = await fetch("/api/worker/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 3, timeBudgetMs: 50_000 }),
      });
      const data = (await response.json()) as {
        error?: string;
        processed?: number;
        failed?: number;
        claimed?: number;
      };
      if (!response.ok) throw new Error(data.error ?? "Falha ao executar fila.");
      toast({
        tone: data.failed ? "error" : "success",
        title: "Fila executada",
        description: `${data.claimed ?? 0} reservado(s), ${data.processed ?? 0} concluído(s), ${
          data.failed ?? 0
        } falha(s).`,
      });
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Fila não executada",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setRunningQueue(false);
    }
  }

  async function retryJob(job: JobRow) {
    setRetryingJob(job.id);
    try {
      const response = await fetch(`/api/jobs/${job.id}/retry`, { method: "POST" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao reenfileirar.");
      toast({ tone: "success", title: "Job reenfileirado" });
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível reenfileirar",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setRetryingJob(null);
    }
  }

  async function testDrive() {
    setHealthLoading(true);
    try {
      const response = await fetch("/api/drive/diagnostics");
      const data = await response.json();
      setHealth(data);
    } catch (error) {
      toast({
        tone: "error",
        title: "Diagnóstico indisponível",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setHealthLoading(false);
    }
  }

  async function setupDriveFolders() {
    setSettingUpDrive(true);
    try {
      const response = await fetch("/api/drive/setup-shared-folder", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Falha ao criar pastas.");
      toast({
        tone: "success",
        title: "Pastas criadas e compartilhadas!",
        description: `Copie os IDs para as variaveis de ambiente do Netlify:\nEntrada: ${data.entradaFolderId}\nProcessados: ${data.processadosFolderId}`,
      });
      // Show folder links in a follow-up way
      setTimeout(() => {
        if (data.entradaLink && data.processadosLink) {
          toast({
            tone: "success",
            title: "Pastas criadas!",
            description: `Entrada: ${data.entradaFolderId}\nProcessados: ${data.processadosFolderId}`,
          });
          // Open links in new tabs
          window.open(data.entradaLink, "_blank");
          window.open(data.processadosLink, "_blank");
        }
      }, 500);
      // Refresh health check
      await testDrive();
    } catch (error) {
      toast({
        tone: "error",
        title: "Nao foi possivel criar pastas",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSettingUpDrive(false);
    }
  }

  async function connectOAuthDrive() {
    try {
      const response = await fetch("/api/drive/oauth/authorize");
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Falha ao iniciar conexao OAuth2.");
      }
      // Redirect the whole page to Google
      if (response.redirected) {
        window.location.href = response.url;
      }
    } catch (error) {
      toast({
        tone: "error",
        title: "Nao foi possivel conectar",
        description: error instanceof Error ? error.message : undefined,
      });
    }
  }

  async function disconnectOAuthDrive() {
    try {
      const response = await fetch("/api/drive/oauth/disconnect", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Falha ao desconectar.");
      toast({ tone: "success", title: "Drive desconectado." });
      setOAuthConnected(false);
    } catch (error) {
      toast({
        tone: "error",
        title: "Nao foi possivel desconectar",
        description: error instanceof Error ? error.message : undefined,
      });
    }
  }

  const [oauthConnected, setOAuthConnected] = React.useState(driveOAuthConnected);

  const filteredLogs = logFilter.trim()
    ? logs.filter((log) =>
        `${log.action} ${log.entity_type} ${log.profiles?.email ?? ""}`
          .toLowerCase()
          .includes(logFilter.toLowerCase()),
      )
    : logs;

  React.useEffect(() => {
    if (tab === "integracoes") loadServiceAccount();
  }, [tab]);

  return (
    <>
      <div className="mb-5 flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                tab === item.key
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {tab === "geral" && (
        <form onSubmit={saveSettings} className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Parâmetros de negócio</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="icms">ICMS (%)</Label>
                  <Input
                    id="icms"
                    inputMode="decimal"
                    value={icms}
                    onChange={(event) => setIcms(event.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Aplicado sobre o valor da cobrança nas mensagens.
                  </p>
                </div>
                <div>
                  <Label htmlFor="pallet">Valor do pallet (R$)</Label>
                  <Input
                    id="pallet"
                    inputMode="decimal"
                    value={pallet}
                    onChange={(event) => setPallet(event.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Usado para calcular a quantidade na paletização.
                  </p>
                </div>
                <div>
                  <Label htmlFor="batch">Lote do worker</Label>
                  <Input
                    id="batch"
                    type="number"
                    min={1}
                    max={20}
                    value={batch}
                    onChange={(event) => setBatch(event.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Jobs processados por ciclo (1 a 20).
                  </p>
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <Checkbox
                      checked={autoSync}
                      onChange={(event) => setAutoSync(event.target.checked)}
                    />
                    Sincronizar Drive automaticamente
                  </label>
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={savingSettings}>
                  <Save className="h-4 w-4" /> Salvar parâmetros
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Como os valores são tratados</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-relaxed text-slate-600">
              <p>
                Os cálculos financeiros usam <strong>centavos inteiros</strong>. O ICMS é
                arredondado por registro e o rateio entre NHBs distribui a sobra de centavos
                para os últimos NHBs, preservando o total original.
              </p>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">
                  Exemplo com os parâmetros atuais
                </p>
                <p className="mt-1 text-slate-700">
                  R$ 100,00 + {icms || "0"}% ={" "}
                  {formatCents(
                    10000 +
                      Math.round((10000 * Math.round(Number(icms.replace(",", ".")) * 100)) / 10000),
                  )}
                </p>
              </div>
              <p>
                A sincronização automática é executada pelo worker (Netlify agendado ou processo
                standalone). Ela apenas enfileira documentos; a leitura/OCR acontece na fila.
              </p>
            </CardContent>
          </Card>
        </form>
      )}

      {tab === "usuarios" && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Liberar acesso</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={createUser} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="lg:col-span-2">
                  <Label htmlFor="user-email">E-mail *</Label>
                  <Input
                    id="user-email"
                    type="email"
                    value={userEmail}
                    onChange={(event) => setUserEmail(event.target.value)}
                    placeholder="pessoa@empresa.com.br"
                  />
                </div>
                <div>
                  <Label htmlFor="user-name">Nome</Label>
                  <Input
                    id="user-name"
                    value={userName}
                    onChange={(event) => setUserName(event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="user-role">Papel</Label>
                  <Select
                    id="user-role"
                    value={userRole}
                    onChange={(event) => setUserRole(event.target.value as "admin" | "member")}
                  >
                    <option value="member">Usuário</option>
                    <option value="admin">Administrador</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="user-password">Senha inicial</Label>
                  <Input
                    id="user-password"
                    type="password"
                    value={userPassword}
                    onChange={(event) => setUserPassword(event.target.value)}
                    placeholder="Opcional"
                  />
                </div>
                <div className="flex items-end lg:col-span-5">
                  <Button type="submit" loading={creatingUser} disabled={!userEmail.trim()}>
                    Liberar acesso
                  </Button>
                  <p className="ml-3 text-[11px] text-slate-400">
                    Com senha: cria a conta já ativa. Sem senha: apenas autoriza o e-mail.
                  </p>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Usuários</CardTitle>
              <Badge variant="neutral">{profiles.length}</Badge>
            </CardHeader>
            <CardContent className="p-0">
              <TableContainer className="rounded-none border-0 shadow-none">
                <Table>
                  <THead>
                    <TR>
                      <TH>Usuário</TH>
                      <TH>Papel</TH>
                      <TH>Status</TH>
                      <TH>Acesso desde</TH>
                      <TH className="text-right">Ações</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {profiles.map((profile) => (
                      <TR key={profile.id}>
                        <TD>
                          <p className="text-sm font-medium text-slate-800">
                            {profile.full_name || "Sem nome"}
                          </p>
                          <p className="text-[11px] text-slate-400">{profile.email}</p>
                        </TD>
                        <TD>
                          <Badge variant={profile.role === "admin" ? "brand" : "neutral"}>
                            {profile.role === "admin" ? "Administrador" : "Usuário"}
                          </Badge>
                        </TD>
                        <TD>
                          <Badge variant={profile.is_active ? "green" : "red"} dot>
                            {profile.is_active ? "Ativo" : "Inativo"}
                          </Badge>
                        </TD>
                        <TD className="text-xs text-slate-500">
                          {formatDateTimeBR(profile.created_at)}
                        </TD>
                        <TD>
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={updatingUser === profile.id}
                              onClick={() => changeRole(profile)}
                            >
                              {profile.role === "admin" ? "Tornar usuário" : "Tornar admin"}
                            </Button>
                            <Button
                              size="sm"
                              variant={profile.is_active ? "ghost" : "subtle"}
                              loading={updatingUser === profile.id}
                              onClick={() => toggleUser(profile)}
                            >
                              {profile.is_active ? "Desativar" : "Ativar"}
                            </Button>
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>E-mails autorizados</CardTitle>
              <Badge variant="neutral">{authorized.length}</Badge>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {authorized.length === 0 && (
                  <p className="text-xs text-slate-500">Nenhum e-mail autorizado.</p>
                )}
                {authorized.map((item) => (
                  <span
                    key={item.email}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600"
                  >
                    {item.email}{" "}
                    <span className="font-sans text-[10px] text-slate-400">
                      · {item.role === "admin" ? "admin" : "usuário"}
                    </span>
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "fila" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
              <QueueCard label="Pendentes" value={queueCounts.pending} tone="amber" />
              <QueueCard label="Em execução" value={queueCounts.running} tone="blue" />
              <QueueCard label="Concluídos" value={queueCounts.done} tone="green" />
              <QueueCard label="Falhas" value={queueCounts.failed} tone="red" />
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => router.refresh()}>
                <RefreshCw className="h-4 w-4" /> Atualizar
              </Button>
              <Button onClick={runQueue} loading={runningQueue}>
                <PlayCircle className="h-4 w-4" /> Executar fila agora
              </Button>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Últimos jobs</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <TableContainer className="rounded-none border-0 shadow-none">
                <Table>
                  <THead>
                    <TR>
                      <TH>Tipo</TH>
                      <TH>Status</TH>
                      <TH>Tentativas</TH>
                      <TH>Criado</TH>
                      <TH>Erro</TH>
                      <TH className="text-right">Ação</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {jobs.map((job) => (
                      <TR key={job.id}>
                        <TD className="font-mono text-[11px]">{job.type}</TD>
                        <TD>
                          <Badge
                            variant={
                              job.status === "done"
                                ? "green"
                                : job.status === "failed"
                                  ? "red"
                                  : job.status === "running"
                                    ? "blue"
                                    : "amber"
                            }
                            dot
                          >
                            {job.status}
                          </Badge>
                        </TD>
                        <TD className="text-xs">
                          {job.attempts}/{job.max_attempts}
                        </TD>
                        <TD className="whitespace-nowrap text-xs text-slate-500">
                          {formatDateTimeBR(job.created_at)}
                        </TD>
                        <TD className="max-w-[260px] truncate text-[11px] text-red-600" title={job.last_error ?? ""}>
                          {job.last_error || "—"}
                        </TD>
                        <TD>
                          <div className="flex justify-end">
                            {job.status === "failed" && (
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={retryingJob === job.id}
                                onClick={() => retryJob(job)}
                              >
                                Tentar novamente
                              </Button>
                            )}
                          </div>
                        </TD>
                      </TR>
                    ))}
                    {jobs.length === 0 && (
                      <TR>
                        <TD colSpan={6} className="py-8 text-center text-xs text-slate-500">
                          Nenhum job registrado.
                        </TD>
                      </TR>
                    )}
                  </TBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>

          <div className="rounded-xl border border-slate-200 bg-white p-4 text-[11px] leading-relaxed text-slate-500 shadow-card">
            A fila é real: os jobs são reservados com <code>SKIP LOCKED</code> no Postgres. No
            Netlify, a Background Function agendada processa até 5 jobs por minuto. Para uso
            contínuo, você pode rodar <code>npm run worker</code> em um serviço Node.
          </div>
        </div>
      )}

      {tab === "integracoes" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Google Drive</CardTitle>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={testDrive} loading={healthLoading}>
                  Testar conexão
                </Button>
                {!oauthConnected ? (
                  <Button variant="primary" size="sm" onClick={connectOAuthDrive}>
                    Conectar Drive Pessoal
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" onClick={disconnectOAuthDrive}>
                    Desconectar
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <StatusLine
                ok={driveConfigured}
                label="Credenciais e pastas configuradas"
                description={
                  driveConfigured
                    ? "Service account e pastas obrigatórias presentes no ambiente."
                    : "Faltam variáveis GOOGLE_* ou DRIVE_FOLDER_* no ambiente."
                }
              />

              <div className="space-y-2">
                <Label htmlFor="sa-json">Service Account JSON</Label>
                <textarea
                  id="sa-json"
                  rows={8}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-mono leading-relaxed text-slate-700 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  placeholder='Cole aqui o JSON da service account (ex: {"type":"service_account",...})'
                  value={serviceAccountJson}
                  onChange={(e) => { setServiceAccountJson(e.target.value); setSaStatus("idle"); }}
                />
                <p className="text-[10px] text-slate-400">
                  Se o JSON estiver salvo no banco, ele é usado automaticamente — não precisa mais da variável GOOGLE_SERVICE_ACCOUNT_JSON no Netlify.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    loading={savingSa}
                    onClick={saveServiceAccount}
                  >
                    Salvar service account
                  </Button>
                  {saStatus === "ok" && (
                    <span className="text-[11px] text-emerald-700">Salvo!</span>
                  )}
                  {saStatus === "error" && (
                    <span className="text-[11px] text-red-600">Erro ao salvar</span>
                  )}
                </div>
              </div>

              {health && (
                <>
                  <StatusLine
                    ok={health.ok}
                    label="Conexão com a API do Drive"
                    description={
                      health.account?.emailAddress
                        ? `Conta: ${health.account.emailAddress}`
                        : health.errors[0] ?? "Sem detalhes."
                    }
                  />
                  <div className="space-y-1.5">
                    {health.folders.map((folder) => (
                      <div
                        key={folder.key}
                        className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2"
                      >
                        <div>
                          <p className="text-xs font-medium capitalize text-slate-700">
                            {folder.key}
                          </p>
                          <p className="text-[10px] text-slate-400">{folder.name ?? folder.error}</p>
                        </div>
                        {folder.accessible ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                            <FolderCheck className="h-3.5 w-3.5" /> Acessível
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-red-600">
                            <XCircle className="h-3.5 w-3.5" /> Sem acesso
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  {health.errors.length > 0 && (
                    <div className="rounded-lg bg-red-50 px-3 py-2 text-[11px] text-red-700">
                      {health.errors.map((error) => (
                        <p key={error}>{error}</p>
                      ))}
                    </div>
                  )}

                  {health && !health.ok && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={setupDriveFolders}
                      loading={settingUpDrive}
                      className="w-full"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      Criar pastas automaticamente no Drive
                    </Button>
                  )}
                </>
              )}

              <p className="text-[11px] text-slate-400">
                Se as pastas nao forem acessiveis, clique no botao acima para cria-las
                automaticamente na conta da service account e compartilhar com voce.
                Depois, copie os IDs para as variaveis de ambiente do Netlify.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Ambiente</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <StatusLine
                ok
                label="Supabase"
                description="URL, anon key e service role configuradas."
              />
              <StatusLine
                ok={driveConfigured}
                label="Google Drive (service account)"
                description={driveConfigured ? "Configurado" : "Pendente de configuração"}
              />
              <StatusLine
                ok={oauthConnected}
                label="Google Drive (conta pessoal)"
                description={
                  oauthConnected ? "Conectado via OAuth2" : "Nao conectado — use o botao acima"
                }
              />
              <StatusLine
                ok={workerSecretConfigured}
                label="WORKER_SECRET"
                description={
                  workerSecretConfigured
                    ? "Endpoint externo do worker protegido por segredo."
                    : "Opcional. Necessário apenas para acionar /api/worker/run externamente."
                }
              />
              <StatusLine
                ok
                label="Lock e fila no Postgres"
                description="Funções claim_processing_jobs e enqueue_job instaladas nas migrations."
              />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "logs" && (
        <Card>
          <CardHeader>
            <CardTitle>Atividades recentes</CardTitle>
            <Input
              value={logFilter}
              onChange={(event) => setLogFilter(event.target.value)}
              placeholder="Filtrar por ação ou usuário"
              className="w-56"
            />
          </CardHeader>
          <CardContent className="p-0">
            <TableContainer className="rounded-none border-0 shadow-none">
              <Table>
                <THead>
                  <TR>
                    <TH>Quando</TH>
                    <TH>Ação</TH>
                    <TH>Entidade</TH>
                    <TH>Usuário</TH>
                    <TH>Detalhes</TH>
                  </TR>
                </THead>
                <TBody>
                  {filteredLogs.map((log) => (
                    <TR key={log.id}>
                      <TD className="whitespace-nowrap text-[11px] text-slate-500">
                        {formatDateTimeBR(log.created_at)}
                        <span className="block text-[10px] text-slate-400">
                          {relativeTime(log.created_at)}
                        </span>
                      </TD>
                      <TD className="font-mono text-[11px]">{log.action}</TD>
                      <TD className="text-xs">{log.entity_type}</TD>
                      <TD className="text-[11px] text-slate-500">
                        {log.profiles?.full_name || log.profiles?.email || "sistema"}
                      </TD>
                      <TD className="max-w-[360px] truncate text-[10px] text-slate-400">
                        {JSON.stringify(log.details)}
                      </TD>
                    </TR>
                  ))}
                  {filteredLogs.length === 0 && (
                    <TR>
                      <TD colSpan={5} className="py-8 text-center text-xs text-slate-500">
                        Nenhuma atividade registrada.
                      </TD>
                    </TR>
                  )}
                </TBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}
    </>
  );
}

function QueueCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "amber" | "blue" | "green" | "red";
}) {
  const tones = {
    amber: "border-amber-100 bg-amber-50 text-amber-800",
    blue: "border-sky-100 bg-sky-50 text-sky-800",
    green: "border-emerald-100 bg-emerald-50 text-emerald-800",
    red: "border-red-100 bg-red-50 text-red-800",
  } as const;
  return (
    <div className={`rounded-xl border px-4 py-3 ${tones[tone]}`}>
      <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide opacity-70">
        <Clock className="h-3 w-3" /> {label}
      </p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}

function StatusLine({
  ok,
  label,
  description,
}: {
  ok: boolean;
  label: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      )}
      <div>
        <p className="text-xs font-medium text-slate-800">{label}</p>
        <p className="text-[11px] leading-relaxed text-slate-500">{description}</p>
      </div>
    </div>
  );
}
