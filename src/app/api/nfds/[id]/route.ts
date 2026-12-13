import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/server/admin";
import { normalizeClientName, normalizeNfdNumber } from "@/lib/core/nfd";
import { logActivity } from "@/lib/server/settings";
import { downloadPdf, deletePdf, getStorageBucket } from "@/lib/server/storage";

interface PatchBody {
  nfdNumber?: string;
  issueDate?: string | null;
  valueCents?: number | null;
  clientName?: string | null;
  uf?: string | null;
  nfoNumber?: string | null;
  occurrence?: string | null;
  reviewNotes?: string | null;
  status?: "revisao" | "processado";
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireUser();
    const { id } = await params;
    const body = (await request.json()) as PatchBody;

    if (body.status && !["revisao", "processado"].includes(body.status)) {
      return Response.json({ error: "Status inválido." }, { status: 400 });
    }
    if (body.uf && !/^[A-Z]{2}$/.test(body.uf)) {
      return Response.json({ error: "UF inválida." }, { status: 400 });
    }
    if (
      body.valueCents !== undefined &&
      body.valueCents !== null &&
      (!Number.isInteger(body.valueCents) || body.valueCents < 0)
    ) {
      return Response.json({ error: "Valor inválido." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: existing } = await supabase
      .from("nfds")
      .select("id, segment, status, document_id")
      .eq("id", id)
      .single();

    if (!existing) {
      return Response.json({ error: "NFD não encontrada." }, { status: 404 });
    }
    const row = existing as { id: string; segment: string; status: string; document_id: string };

    let clientId: string | null = null;
    if (body.clientName?.trim()) {
      const normalized = normalizeClientName(body.clientName);
      const { data: client } = await supabase
        .from("clients")
        .upsert(
          {
            name: body.clientName.trim(),
            name_normalized: normalized,
            uf: body.uf ?? null,
          },
          { onConflict: "name_normalized" },
        )
        .select("id")
        .single();
      clientId = (client as { id: string } | null)?.id ?? null;
    }

    const normalizedNfd = normalizeNfdNumber(body.nfdNumber ?? "");
    const status = body.status ?? (row.status === "revisao" ? "revisao" : row.status);

    const { error } = await supabase
      .from("nfds")
      .update({
        nfd_number: body.nfdNumber?.trim() || null,
        normalized_nfd: normalizedNfd || null,
        issue_date: body.issueDate || null,
        value_cents: body.valueCents ?? null,
        client_id: clientId,
        client_name: body.clientName?.trim() || null,
        uf: body.uf || null,
        nfo_number: body.nfoNumber?.trim() || null,
        occurrence: body.occurrence?.trim() || null,
        review_notes: body.reviewNotes?.trim() || null,
        status,
        reviewed_by: context.userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      if (error.code === "23505") {
        return Response.json(
          { error: "Já existe uma NFD com este número neste grupo." },
          { status: 409 },
        );
      }
      throw new Error(error.message);
    }

    await supabase.from("nfd_processing_events").insert({
      nfd_id: id,
      status,
      message: "Dados revisados manualmente.",
      details: { reviewed_by: context.userId },
    });

    await logActivity(supabase, {
      userId: context.userId,
      action: "nfd.revisada",
      entityType: "nfd",
      entityId: id,
      details: { status, nfd_number: body.nfdNumber },
    });

    // O admin client mantém o documento sincronizado mesmo se a RLS limitar updates.
    try {
      const admin = createAdminClient();
      await admin.from("documents").update({ status }).eq("id", row.document_id);
    } catch {
      // não bloqueia a revisão
    }

    const { data: updated } = await supabase.from("nfds").select("*").eq("id", id).single();
    return Response.json({ nfd: updated });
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

    const admin = createAdminClient();

    // Busca NFD com documento vinculado
    const { data: nfd, error: nfdError } = await admin
      .from("nfds")
      .select("id, document_id")
      .eq("id", id)
      .maybeSingle();

    if (nfdError || !nfd) {
      return Response.json({ error: "NFD não encontrada." }, { status: 404 });
    }

    const row = nfd as { id: string; document_id: string | null };

    // Se houver documento, apaga o PDF do storage primeiro
    if (row.document_id) {
      const { data: doc } = await admin
        .from("documents")
        .select("id, storage_path")
        .eq("id", row.document_id)
        .maybeSingle();

      const docRow = doc as { id: string; storage_path: string | null } | null;
      if (docRow?.storage_path) {
        try {
          await deletePdf(docRow.storage_path);
        } catch {
          // continua mesmo se o PDF já não existir no storage
        }
      }

      await admin.from("documents").delete().eq("id", row.document_id);
    }

    await admin.from("nfd_processing_events").delete().eq("nfd_id", id);
    await admin.from("nfds").delete().eq("id", id);

    await logActivity(admin, {
      userId: context.userId,
      action: "nfds.deletada",
      entityType: "nfd",
      entityId: id,
      details: {},
    });

    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
