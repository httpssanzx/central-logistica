import { requireUser, errorResponse } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

interface SetupResult {
  ok: boolean;
  message: string;
}

export async function POST() {
  try {
    await requireUser();
    return Response.json({
      ok: false,
      message:
        "O sistema agora usa Supabase Storage. Crie o bucket 'pdfs' no Supabase Dashboard → Storage. O bucket é criado automaticamente se as migrations forem aplicadas corretamente.",
    } satisfies Partial<SetupResult>);
  } catch (error) {
    return errorResponse(error);
  }
}
