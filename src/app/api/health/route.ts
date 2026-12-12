import { env, hasDriveEnv, hasSupabaseEnv } from "@/lib/env";

export async function GET() {
  return Response.json({
    ok: hasSupabaseEnv(),
    time: new Date().toISOString(),
    integrations: {
      supabase: hasSupabaseEnv(),
      googleDrive: hasDriveEnv(),
      workerSecret: Boolean(env("WORKER_SECRET")),
    },
  });
}
