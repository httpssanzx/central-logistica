import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateMessagesPdf } from "@/lib/server/pdf";
import type { ChargeRow } from "@/lib/types";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await params;
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("charges")
      .select("*, charge_nhbs(*)")
      .eq("id", id)
      .single();

    if (error || !data) {
      return Response.json({ error: "Cobrança não encontrada." }, { status: 404 });
    }

    const charge = data as ChargeRow;
    const messageText =
      charge.issuance_with_value_messages || charge.collection_message || "";
    const blocks = messageText
      .split("\n\n---\n\n")
      .map((block) => block.trim())
      .filter(Boolean);

    const pdf = await generateMessagesPdf({
      title: "Emissões de cobrança",
      subtitle: `NF ${charge.nf_text} · ${new Date().toLocaleDateString("pt-BR")}`,
      blocks: blocks.length > 0 ? blocks : [messageText || "Sem mensagem gerada."],
    });

    const url = new URL(request.url);
    const disposition = url.searchParams.get("inline") === "1" ? "inline" : "attachment";

    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="cobranca-${charge.nf_text.replace(/[^\w-]+/g, "-")}.pdf"`,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
