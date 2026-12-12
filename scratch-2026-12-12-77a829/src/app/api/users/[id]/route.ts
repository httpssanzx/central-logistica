import { z } from "zod";
import { requireAdmin, errorResponse } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/server/admin";
import { logActivity } from "@/lib/server/settings";

const schema = z.object({
  isActive: z.boolean().optional(),
  role: z.enum(["admin", "member"]).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireAdmin();
    const { id } = await params;
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Dados inválidos." }, { status: 400 });

    if (id === context.userId) {
      const isDemoting = parsed.data.role !== undefined && parsed.data.role !== "admin";
      const isDeactivating = parsed.data.isActive === false;
      if (isDemoting || isDeactivating) {
        return Response.json(
          { error: "Você não pode remover o próprio acesso de administrador." },
          { status: 400 },
        );
      }
    }

    const update: Record<string, unknown> = {};
    if (parsed.data.isActive !== undefined) update.is_active = parsed.data.isActive;
    if (parsed.data.role !== undefined) update.role = parsed.data.role;
    if (Object.keys(update).length === 0) {
      return Response.json({ error: "Nada para atualizar." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("profiles")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();

    if (error) throw new Error(error.message);

    await logActivity(admin, {
      userId: context.userId,
      action: "user.updated",
      entityType: "user",
      entityId: id,
      details: update,
    });

    return Response.json({ profile: data });
  } catch (error) {
    return errorResponse(error);
  }
}
