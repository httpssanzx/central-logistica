import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/lib/server/settings";
import { PageHeader } from "@/components/ui/page";
import { ChargesWorkspace } from "@/components/charges/charges-workspace";
import type { ChargeRow } from "@/lib/types";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cobranças" };

const ALLOWED_STATUS = new Set(["falta_cobrar", "aprovado", "emitida", "cancelado"]);
const ALLOWED_TYPES = new Set(["paletizacao", "descarga", "diaria", "pernoite", "armazenagem"]);

export default async function CobrancasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawQ = typeof params.q === "string" ? params.q : "";
  const q = rawQ.replace(/[,()%]/g, "").trim();
  const status = typeof params.status === "string" && ALLOWED_STATUS.has(params.status) ? params.status : "all";
  const type = typeof params.type === "string" && ALLOWED_TYPES.has(params.type) ? params.type : "all";
  const page = Math.max(1, Number.parseInt(String(params.page ?? "1"), 10) || 1);
  const pageSize = 20;

  const supabase = await createSupabaseServerClient();
  const settings = await getBusinessSettings(supabase);

  let query = supabase
    .from("charges")
    .select("*, charge_nhbs(*)", { count: "exact" });

  if (q) {
    query = query.or(
      `nf_text.ilike.%${q}%,client_name.ilike.%${q}%,nhb_text.ilike.%${q}%`,
    );
  }
  if (status === "emitida") {
    query = query.eq("issued", true);
  } else if (status !== "all") {
    query = query.eq("status", status);
  }
  if (type !== "all") {
    query = query.eq("type", type);
  }

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (error) {
    return (
      <>
        <PageHeader title="Cobranças" />
        <Card className="p-6">
          <p className="text-sm font-medium text-red-700">Não foi possível carregar as cobranças.</p>
          <p className="mt-1 text-xs text-slate-500">{error.message}</p>
          <p className="mt-2 text-xs text-slate-500">
            Verifique se as migrations do Supabase foram aplicadas.
          </p>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Cobranças"
        description="Mensagens, rateio entre NHBs e emissão gerados com as regras da operação."
      />
      <ChargesWorkspace
        initialCharges={(data ?? []) as unknown as ChargeRow[]}
        total={count ?? 0}
        page={page}
        pageSize={pageSize}
        icmsBasisPoints={settings.icmsBasisPoints}
        palletUnitCents={settings.palletUnitCents}
        q={rawQ}
        status={status}
        type={type}
      />
    </>
  );
}
