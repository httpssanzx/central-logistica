import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { downloadPdf } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    await requireUser();
    const { fileId } = await params;
    const supabase = await createSupabaseServerClient();

    // Look up the document by drive_file_id for backwards compat,
    // or by storage_path if it's a path
    let storagePath = fileId;

    const { data: byDrive } = await supabase
      .from("documents")
      .select("id, name, mime_type")
      .eq("drive_file_id", fileId)
      .maybeSingle();

    if (byDrive) {
      const doc = byDrive as { id: string; name: string; mime_type: string };
      const { data: byStorage } = await supabase
        .from("documents")
        .select("storage_path")
        .eq("id", doc.id)
        .single();
      const path = (byStorage as { storage_path: string } | null)?.storage_path;
      if (path) storagePath = path;
    }

    const buffer = await downloadPdf(storagePath);
    const url = new URL(request.url);
    const download = url.searchParams.get("download") === "1";

    const safeName = (byDrive?.name ?? storagePath.split("/").pop() ?? "documento.pdf").replace(/["\r\n]/g, "");

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": (byDrive?.mime_type ?? "application/pdf"),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
