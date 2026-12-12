import { z } from "zod";
import { requireAdmin, errorResponse } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/server/admin";
import { logActivity } from "@/lib/server/settings";

const schema = z.object({
  icmsBasisPoints: z.number().int().min(0).max(10000),
  palletUnitCents: z.number().int().min(1).max(1_000_000),
  processingBatchSize: z.number().int().min(1).max(20),
  nfdAutoSync: z.boolean(),
});

export async function PATCH(request: Request) {
  try {
    const context = await requireAdmin();
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return Response.json({ error: "Configurações inválidas." }, { status: 400 });
    }

    const admin = createAdminClient();
    const entries: Array<[string, unknown]> = [
      ["icms_basis_points", parsed.data.icmsBasisPoints],
      ["pallet_unit_cents", parsed.data.palletUnitCents],
      ["processing_batch_size", parsed.data.processingBatchSize],
      ["nfd_auto_sync", parsed.data.nfdAutoSync],
    ];

    for (const [key, value] of entries) {
      const { error } = await admin.from("app_settings").upsert(
        {
          key,
          value,
          updated_by: context.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      );
      if (error) throw new Error(`Falha ao salvar ${key}: ${error.message}`);
    }

    await logActivity(admin, {
      userId: context.userId,
      action: "settings.updated",
      entityType: "settings",
      details: parsed.data,
    });

    return Response.json({ ok: true, settings: parsed.data });
  } catch (error) {
    return errorResponse(error);
  }
}
