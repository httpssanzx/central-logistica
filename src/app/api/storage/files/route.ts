import { requireUser, errorResponse } from "@/lib/server/auth";
import { listPdfs, getStorageBucket } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
) {
  try {
    await requireUser();
    const url = new URL(request.url);
    const folder = url.searchParams.get("folder") || "entrada";

    const files = await listPdfs(folder);

    return Response.json({
      ok: true,
      bucket: getStorageBucket(),
      folder,
      files: files.map((f) => ({
        name: f.name,
        id: f.id,
        size: f.metadata?.size,
        created_at: f.created_at,
        updated_at: f.updated_at,
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
