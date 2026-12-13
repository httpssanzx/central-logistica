import { requireUser, errorResponse } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/server/admin";

export const dynamic = "force-dynamic";

const CUSTOM_STATUSES = [
  "resolvido",
  "pendente",
  "em_buscas",
  "separado_devolucao",
];

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireUser();
    const { id } = await params;
    const body = await request.json();

    const customStatus = typeof body.custom_status === "string" ? body.custom_status.trim() : null;
    const notes = typeof body.notes === "string" ? body.notes.trim() : null;

    if (customStatus && !CUSTOM_STATUSES.includes(customStatus)) {
      return Response.json({ error: "Status inválido." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("nfds")
      .update({
        custom_status: customStatus,
        notes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("id, custom_status, notes")
      .single();

    if (error) {
      console.error("Erro ao atualizar status customizado:", error);
      return Response.json(
        { error: `Falha ao atualizar: ${error.message}` },
        { status: 500 },
      );
    }
    if (!data) {
      return Response.json({ error: "NFD não encontrada." }, { status: 404 });
    }

    await admin.from("activity_logs").insert({
      user_id: context.userId,
      action: "nfds.update_custom",
      entity_type: "nfd",
      entity_id: id,
      details: { custom_status: customStatus, notes },
    });

    return Response.json({ ok: true, custom_status: data.custom_status, notes: data.notes });
  } catch (error) {
    return errorResponse(error);
  }
}
