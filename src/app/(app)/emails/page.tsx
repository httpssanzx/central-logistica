import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { EmailsWorkspace } from "@/components/emails/emails-workspace";
import type { BoSiglaRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "E-mails de B.O." };

export default async function EmailsPage() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bo_siglas")
    .select("*, bo_recipients(*)")
    .order("sigla", { ascending: true });

  if (error) {
    return (
      <>
        <PageHeader title="E-mails de B.O." />
        <Card className="p-6">
          <p className="text-sm font-medium text-red-700">Não foi possível carregar as siglas.</p>
          <p className="mt-1 text-xs text-slate-500">{error.message}</p>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="E-mails de B.O."
        description="Consulte destinatários por sigla, normalize endereços e mantenha os contatos atualizados."
      />
      <EmailsWorkspace siglas={(data ?? []) as unknown as BoSiglaRow[]} />
    </>
  );
}
