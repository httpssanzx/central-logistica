import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateMessagesPdf } from "@/lib/server/pdf";
import type { ChargeRow } from "@/lib/types";

/**
 * Gera um PDF consolidado das emissões.
 * Body: { ids?: string[] } — sem ids, considera todas as cobranças aprovadas
 * que possuem mensagens de emissão.
 */
export async function POST(request: Request) {
  try {
    await requireUser();
    const body = (await request.json().catch(() => ({}))) as { ids?: unknown };
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((id): id is string => typeof id === "string")
      : [];

    const supabase = await createSupabaseServerClient();
    let query = supabase
      .from("charges")
      .select("*, charge_nhbs(*)")
      .eq("status", "aprovado")
      .order("created_at", { ascending: true });

    if (ids.length > 0) {
      query = query.in("id", ids);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const charges = (data ?? []) as ChargeRow[];
    const blocks: string[] = [];

    for (const charge of charges) {
      const text =
        charge.issuance_with_value_messages ||
        charge.issuance_messages ||
        charge.collection_message;
      if (!text) continue;
      for (const block of text.split("\n\n---\n\n")) {
        if (block.trim()) blocks.push(block.trim());
      }
    }

    const pdf = await generateMessagesPdf({
      title: "Emissões",
      subtitle: `${new Date().toLocaleDateString("pt-BR")} · ${charges.length} cobrança(s) · ${blocks.length} registro(s)`,
      blocks,
    });

    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="emissoes-${new Date().toISOString().slice(0, 10)}.pdf"`,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
