import { requireUser, errorResponse } from "@/lib/server/auth";
import { reprocessNfd } from "@/lib/server/nfd-processor";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireUser();
    const { id } = await params;
    const jobId = await reprocessNfd(id, context.userId);
    return Response.json({ ok: true, jobId });
  } catch (error) {
    return errorResponse(error);
  }
}
