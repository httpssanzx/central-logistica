import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createCharge, updateCharge, deleteCharge } from "@/lib/server/charges-service";
import { chargePayloadSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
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

    const { data: events } = await supabase
      .from("charge_events")
      .select("*")
      .eq("charge_id", id)
      .order("created_at", { ascending: false })
      .limit(50);

    return Response.json({ charge: data, events: events ?? [] });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireUser();
    const { id } = await params;
    const body = await request.json();
    const parsed = chargePayloadSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "Dados inválidos.", issues: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseServerClient();
    await updateCharge(supabase, context.userId, id, parsed.data);

    const { data } = await supabase
      .from("charges")
      .select("*, charge_nhbs(*)")
      .eq("id", id)
      .single();

    return Response.json({ charge: data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireUser();
    const { id } = await params;
    const supabase = await createSupabaseServerClient();

    // Verify charge exists first
    const { data: existing } = await supabase
      .from("charges")
      .select("id, nf_text")
      .eq("id", id)
      .single();

    if (!existing) {
      return Response.json({ error: "Cobrança não encontrada." }, { status: 404 });
    }

    await deleteCharge(supabase, context.userId, id);

    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

