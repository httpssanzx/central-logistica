import { z } from "zod";
import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidEmail, normalizeEmail } from "@/lib/core/emails";

const schema = z.object({
  email: z.string().trim().min(3).max(254).optional(),
  name: z.string().trim().max(200).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await params;
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Dados inválidos." }, { status: 400 });

    const update: Record<string, unknown> = {};
    if (parsed.data.email !== undefined) {
      const email = normalizeEmail(parsed.data.email);
      if (!isValidEmail(email)) {
        return Response.json({ error: "Endereço de e-mail inválido." }, { status: 400 });
      }
      update.email = email;
    }
    if (parsed.data.name !== undefined) update.name = parsed.data.name;
    if (parsed.data.active !== undefined) update.active = parsed.data.active;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("bo_recipients")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return Response.json({ error: "E-mail já vinculado a esta sigla." }, { status: 409 });
      }
      throw new Error(error.message);
    }
    return Response.json({ recipient: data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await params;
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from("bo_recipients").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
