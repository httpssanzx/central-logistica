import { requireUser, errorResponse } from "@/lib/server/auth";
import { uploadBuffer, hasOAuthConfig, oauthUploadBuffer } from "@/lib/server/google-drive";
import { createAdminClient } from "@/lib/server/admin";
import { classifyNfdGroup } from "@/lib/core/nfd";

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
    const { resolveDriveConfig } = await import("@/lib/env");
    const config = await resolveDriveConfig();

    // Upload to Drive entrada folder — try service account first, OAuth2 as fallback
    let driveFile: { id: string; name: string; mimeType: string; size?: string; md5Checksum?: string; webViewLink?: string };
    try {
      driveFile = await uploadBuffer(file.name, file.type, buffer, config.entradaFolderId);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "";
      const isServiceAccountBlocked =
        msg.includes("storage quota") ||
        msg.includes("storageQuota") ||
        msg.includes("not a Google Account") ||
        msg.includes("403") ||
        msg.includes("forbidden");

      if (isServiceAccountBlocked && hasOAuthConfig()) {
        try {
          driveFile = await oauthUploadBuffer(
            file.name,
            file.type,
            buffer,
            config.entradaFolderId,
          );
        } catch (oauthError) {
          return Response.json(
            {
              error: "Falha ao enviar para o Drive (service account bloqueada, OAuth2 também falhou).",
              details: { serviceAccount: msg, oauth: oauthError instanceof Error ? oauthError.message : String(oauthError) },
            },
            { status: 403 },
          );
        }
      } else {
        return Response.json(
          {
            error: "Falha ao enviar para o Google Drive.",
            details: msg,
          },
          { status: 500 },
        );
      }
    }

    // Register in database
    const admin = createAdminClient();
    const segment = classifyNfdGroup(file.name);

    const { data: document, error: docError } = await admin
      .from("documents")
      .insert({
        drive_file_id: driveFile.id,
        drive_folder_id: config.entradaFolderId,
        name: driveFile.name,
        mime_type: driveFile.mimeType,
        size_bytes: Number(driveFile.size ?? buffer.length),
        checksum: driveFile.md5Checksum ?? null,
        category: segment ? "nfd" : "outro",
        folder_kind: "upload",
        drive_created_at: new Date().toISOString(),
        drive_modified_at: new Date().toISOString(),
        web_view_link: driveFile.webViewLink ?? null,
        status: segment ? "aguardando" : "nao_classificado",
      })
      .select("id")
      .single();

    if (docError || !document) {
      // Try to clean up the Drive file
      try {
        const { trashFile, oauthTrashFile } = await import("@/lib/server/google-drive");
        await trashFile(driveFile.id).catch(async () => {
          if (hasOAuthConfig()) await oauthTrashFile(driveFile.id);
        });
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
          p_payload: { nfdId, documentId, fileId: driveFile.id },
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
        queued,
      },
    });

    return Response.json({
      ok: true,
      documentId,
      nfdId,
      driveFileId: driveFile.id,
      fileName: file.name,
      segment: segment ?? null,
      queued,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
