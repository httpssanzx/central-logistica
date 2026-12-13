import { env, hasSupabaseEnv, STORAGE_BUCKET } from "@/lib/env";
import { createAdminClient } from "@/lib/server/admin";

export async function GET() {
  let storageOk = false;
  try {
    const admin = createAdminClient();
    const { error } = await admin.storage.from(STORAGE_BUCKET).list("", { limit: 1 });
    storageOk = !error;
  } catch {
    storageOk = false;
  }

  return Response.json({
    ok: hasSupabaseEnv(),
    time: new Date().toISOString(),
    integrations: {
      supabase: hasSupabaseEnv(),
      storage: storageOk,
      workerSecret: Boolean(env("WORKER_SECRET")),
    },
  });
}
