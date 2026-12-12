import { z } from "zod";
import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeSigla } from "@/lib/core/emails";

const schema = z.object({
  sigla: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(300).optional(),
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
    if (parsed.data.sigla !== undefined) {
      const sigla = normalizeSigla(parsed.data.sigla);
      if (!sigla) return Response.json({ error: "Sigla inválida." }, { status: 400 });
      update.sigla = sigla;
    }
    if (parsed.data.description !== undefined) update.description = parsed.data.description;
    if (parsed.data.active !== undefined) update.active = parsed.data.active;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("bo_siglas")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return Response.json({ error: "Já existe uma sigla com este nome." }, { status: 409 });
      }
      throw new Error(error.message);
    }
    return Response.json({ sigla: data });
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
    const { error } = await supabase.from("bo_siglas").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
