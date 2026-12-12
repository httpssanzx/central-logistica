import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser, errorResponse } from "@/lib/server/auth";
import { downloadFileBuffer } from "@/lib/server/google-drive";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    await requireUser();
    const { fileId } = await params;
    const supabase = await createSupabaseServerClient();

    const { data: document } = await supabase
      .from("documents")
      .select("name, mime_type")
      .eq("drive_file_id", fileId)
      .maybeSingle();

    if (!document) {
      return Response.json({ error: "Documento não registrado no sistema." }, { status: 404 });
    }

    const buffer = await downloadFileBuffer(fileId);
    const url = new URL(request.url);
    const download = url.searchParams.get("download") === "1";
    const safeName = (document as { name: string }).name.replace(/["\r\n]/g, "");

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": (document as { mime_type: string }).mime_type || "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
