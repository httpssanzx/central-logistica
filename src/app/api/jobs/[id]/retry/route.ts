import { requireAdmin, errorResponse } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/server/admin";
import { reprocessNfd } from "@/lib/server/nfd-processor";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin();
    const { id } = await params;
    const admin = createAdminClient();

    const { data: job } = await admin.from("processing_jobs").select("*").eq("id", id).single();
    if (!job) return Response.json({ error: "Job não encontrado." }, { status: 404 });

    const row = job as {
      id: string;
      status: string;
      type: string;
      payload: Record<string, unknown>;
    };

    if (row.type === "nfd.process" && typeof row.payload?.nfdId === "string") {
      const result = await reprocessNfd(row.payload.nfdId, null, admin);
      return Response.json({ ok: true, jobId: result.jobId });
    }

    const { error } = await admin
      .from("processing_jobs")
      .update({
        status: "pending",
        attempts: 0,
        available_at: new Date().toISOString(),
        locked_at: null,
        locked_by: null,
        last_error: null,
        finished_at: null,
      })
      .eq("id", id);

    if (error) throw new Error(error.message);
    return Response.json({ ok: true, jobId: id });
  } catch (error) {
    return errorResponse(error);
  }
}
