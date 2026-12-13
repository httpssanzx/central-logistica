import { requireUser, errorResponse } from "@/lib/server/auth";
import { downloadPdf } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string }> },
) {
  try {
    await requireUser();
    const { path: encodedPath } = await params;
    const path = decodeURIComponent(encodedPath);

    if (!path) {
      return Response.json({ error: "Caminho do arquivo não informado." }, { status: 400 });
    }

    const buffer = await downloadPdf(path);
    const fileName = path.split("/").pop() ?? "documento.pdf";
    const safeName = fileName.replace(/["\r\n]/g, "");

    const url = new URL(request.url);
    const download = url.searchParams.get("download") === "1";

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
