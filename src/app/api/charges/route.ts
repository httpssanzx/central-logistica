import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createCharge } from "@/lib/server/charges-service";
import { chargePayloadSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const context = await requireUser();
    const body = await request.json();
    const parsed = chargePayloadSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "Dados inválidos.", issues: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseServerClient();
    const id = await createCharge(supabase, context.userId, parsed.data);
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
