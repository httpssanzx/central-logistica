import { requireUser, errorResponse } from "@/lib/server/auth";
import { uploadPdf, getStorageBucket } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const context = await requireUser();
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const folder = (formData.get("folder") as string) || "entrada";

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
    const result = await uploadPdf(folder, file.name, buffer);

    return Response.json({
      ok: true,
      path: result.path,
      bucket: getStorageBucket(),
      size: result.size,
      uploadedBy: context.userId,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
