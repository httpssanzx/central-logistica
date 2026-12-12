import { z } from "zod";
import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeSigla } from "@/lib/core/emails";
import { logActivity } from "@/lib/server/settings";

const schema = z.object({
  sigla: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const context = await requireUser();
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return Response.json({ error: "Dados inválidos." }, { status: 400 });
    }

    const sigla = normalizeSigla(parsed.data.sigla);
    if (!sigla) return Response.json({ error: "Sigla inválida." }, { status: 400 });

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("bo_siglas")
      .insert({ sigla, description: parsed.data.description })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return Response.json({ error: "Esta sigla já está cadastrada." }, { status: 409 });
      }
      throw new Error(error.message);
    }

    await logActivity(supabase, {
      userId: context.userId,
      action: "bo_sigla.created",
      entityType: "bo_sigla",
      entityId: (data as { id: string }).id,
      details: { sigla },
    });

    return Response.json({ sigla: data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
