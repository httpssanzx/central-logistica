import { z } from "zod";
import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidEmail, normalizeEmail } from "@/lib/core/emails";

const schema = z.object({
  siglaId: z.string().uuid(),
  email: z.string().trim().min(3).max(254),
  name: z.string().trim().max(200).optional().default(""),
});

export async function POST(request: Request) {
  try {
    await requireUser();
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Dados inválidos." }, { status: 400 });

    const email = normalizeEmail(parsed.data.email);
    if (!isValidEmail(email)) {
      return Response.json({ error: "Endereço de e-mail inválido." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("bo_recipients")
      .insert({
        sigla_id: parsed.data.siglaId,
        email,
        name: parsed.data.name,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return Response.json({ error: "Este e-mail já está vinculado à sigla." }, { status: 409 });
      }
      throw new Error(error.message);
    }

    return Response.json({ recipient: data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
