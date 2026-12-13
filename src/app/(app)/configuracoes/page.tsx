import { ShieldAlert } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/lib/server/settings";
import { PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { SettingsWorkspace } from "@/components/settings/settings-workspace";
import { hasDriveEnv } from "@/lib/env";
import type { ActivityLogRow, JobRow, Profile } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Configurações" };

interface AuthorizedEmail {
  email: string;
  full_name: string;
  role: string;
  created_at: string;
}

export default async function ConfiguracoesPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: ownProfile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", user?.id ?? "")
    .maybeSingle();

  if (!ownProfile || (ownProfile as { role: string }).role !== "admin") {
    return (
      <>
        <PageHeader title="Configurações" />
        <Card className="flex items-center gap-3 p-6">
          <ShieldAlert className="h-5 w-5 text-amber-600" />
          <div>
            <p className="text-sm font-medium text-slate-800">Acesso restrito</p>
            <p className="text-xs text-slate-500">
              Somente administradores podem alterar configurações, usuários e integrações.
            </p>
          </div>
        </Card>
      </>
    );
  }

  const [settings, profilesResult, authorizedResult, jobsResult, logsResult, pending, running, done, failed, oauthTokensResult] =
    await Promise.all([
      getBusinessSettings(supabase),
      supabase.from("profiles").select("*").order("created_at", { ascending: true }),
      supabase.from("authorized_emails").select("*").order("email", { ascending: true }),
      supabase.from("processing_jobs").select("*").order("created_at", { ascending: false }).limit(20),
      supabase
        .from("activity_logs")
        .select("*, profiles(full_name, email)")
        .order("created_at", { ascending: false })
        .limit(80),
      supabase.from("processing_jobs").select("*", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("processing_jobs").select("*", { count: "exact", head: true }).eq("status", "running"),
      supabase.from("processing_jobs").select("*", { count: "exact", head: true }).eq("status", "done"),
      supabase.from("processing_jobs").select("*", { count: "exact", head: true }).eq("status", "failed"),
      supabase.from("app_settings").select("value").eq("key", "google_oauth_tokens").maybeSingle(),
    ]);

  const driveOAuthConnected = Boolean((oauthTokensResult.data as { value?: { refresh_token?: string } } | null)?.value?.refresh_token);

  return (
    <>
      <PageHeader
        title="Configurações"
        description="Parâmetros de negócio, usuários, fila de processamento, integrações e logs."
      />
      <SettingsWorkspace
        settings={settings}
        profiles={(profilesResult.data ?? []) as unknown as Profile[]}
        authorized={(authorizedResult.data ?? []) as unknown as AuthorizedEmail[]}
        jobs={(jobsResult.data ?? []) as unknown as JobRow[]}
        queueCounts={{
          pending: pending.count ?? 0,
          running: running.count ?? 0,
          done: done.count ?? 0,
          failed: failed.count ?? 0,
        }}
        logs={
          (logsResult.data ?? []) as unknown as Array<
            ActivityLogRow & { profiles?: { full_name: string; email: string } | null }
          >
        }
        driveConfigured={hasDriveEnv()}
        driveOAuthConnected={driveOAuthConnected}
        workerSecretConfigured={Boolean(process.env.WORKER_SECRET)}
      />
    </>
  );
}
