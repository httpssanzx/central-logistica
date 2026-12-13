import { requireUser, errorResponse } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/server/admin";
import { classifyNfdGroup } from "@/lib/core/nfd";
import { uploadPdf, getStorageBucket } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const context = await requireUser();
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return Response.json({ error: "Nenhum arquivo enviado." }, { status: 400 });
    }

    if (file.type !== "application/pdf") {
      return Response.json({ error: "Apenas arquivos PDF são aceitos." }, { status: 400 });
    }

    if (file.size > 50 * 1024 * 1024) {
      return Response.json({ error: "Arquivo muito grande (máximo 50 MB)." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const segment = classifyNfdGroup(file.name);

    // Upload to Supabase Storage (entrada folder)
    let storagePath: string;
    try {
      const result = await uploadPdf("entrada", file.name, buffer);
      storagePath = result.path;
    } catch (uploadError) {
      console.error("Falha no upload:", uploadError);
      return Response.json(
        {
          error: "Falha ao enviar o PDF.",
          details: uploadError instanceof Error ? uploadError.message : String(uploadError),
        },
        { status: 500 },
      );
    }

    // Register in database
    const admin = createAdminClient();
    const { data: document, error: docError } = await admin
      .from("documents")
      .insert({
        drive_file_id: storagePath,
        storage_path: storagePath,
        name: file.name,
        mime_type: file.type,
        size_bytes: buffer.length,
        category: segment ? "nfd" : "outro",
        folder_kind: "upload",
        status: segment ? "aguardando" : "nao_classificado",
      })
      .select("id")
      .single();

    if (docError || !document) {
      // Try to clean up the uploaded file
      try {
        const { deletePdf } = await import("@/lib/server/storage");
        await deletePdf(storagePath);
      } catch {
        // ignore cleanup error
      }
      return Response.json({ error: "Falha ao registrar documento no banco." }, { status: 500 });
    }

    const documentId = (document as { id: string }).id;
    let nfdId: string | null = null;
    let queued = false;

    if (segment) {
      const { data: nfd, error: nfdError } = await admin
        .from("nfds")
        .insert({
          document_id: documentId,
          segment,
          status: "aguardando",
        })
        .select("id")
        .single();

      if (nfd && !nfdError) {
        nfdId = (nfd as { id: string }).id;

        const { error: queueError } = await admin.rpc("enqueue_job", {
          p_type: "nfd.process",
          p_payload: { nfdId, documentId, storagePath },
          p_dedupe_key: `nfd:${nfdId}`,
          p_priority: 0,
        });

        queued = !queueError;
      }
    }

    await admin.from("activity_logs").insert({
      user_id: context.userId,
      action: "nfds.upload",
      entity_type: "document",
      entity_id: documentId,
      details: {
        fileName: file.name,
        fileSize: file.size,
        segment: segment ?? null,
        storageBucket: getStorageBucket(),
        storagePath,
        queued,
      },
    });

    return Response.json({
      ok: true,
      documentId,
      nfdId,
      storagePath,
      fileName: file.name,
      bucket: getStorageBucket(),
      segment: segment ?? null,
      queued,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
