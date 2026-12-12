import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin, errorResponse } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/server/admin";
import { isValidEmail, normalizeEmail } from "@/lib/core/emails";
import { logActivity } from "@/lib/server/settings";

const schema = z.object({
  email: z.string().trim().min(3).max(254),
  fullName: z.string().trim().max(200).optional().default(""),
  role: z.enum(["admin", "member"]).default("member"),
  password: z.string().min(8).max(72).optional(),
});

async function findAuthUserByEmail(admin: SupabaseClient, email: string) {
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    const found = data.users.find((user) => user.email?.toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 1000) break;
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const context = await requireAdmin();
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return Response.json(
        { error: "Dados inválidos. A senha, quando informada, precisa ter ao menos 8 caracteres." },
        { status: 400 },
      );
    }

    const email = normalizeEmail(parsed.data.email);
    if (!isValidEmail(email)) {
      return Response.json({ error: "E-mail inválido." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { error: authorizeError } = await admin.from("authorized_emails").upsert(
      {
        email,
        full_name: parsed.data.fullName,
        role: parsed.data.role,
        created_by: context.userId,
      },
      { onConflict: "email" },
    );
    if (authorizeError) throw new Error(authorizeError.message);

    const existing = await findAuthUserByEmail(admin, email);

    if (!existing && !parsed.data.password) {
      await logActivity(admin, {
        userId: context.userId,
        action: "user.authorized_only",
        entityType: "user",
        entityId: email,
        details: { role: parsed.data.role },
      });
      return Response.json({
        authorizedOnly: true,
        message:
          "E-mail autorizado. A pessoa precisa criar a conta no Supabase Auth usando este e-mail.",
      });
    }

    if (existing) {
      const updates: Parameters<typeof admin.auth.admin.updateUserById>[1] = {
        email_confirm: true,
        user_metadata: { full_name: parsed.data.fullName },
      };
      if (parsed.data.password) updates.password = parsed.data.password;
      const { error: updateError } = await admin.auth.admin.updateUserById(existing.id, updates);
      if (updateError) throw new Error(updateError.message);

      await admin
        .from("profiles")
        .update({
          is_active: true,
          role: parsed.data.role,
          full_name: parsed.data.fullName || undefined,
        })
        .eq("id", existing.id);
    } else {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password: parsed.data.password!,
        email_confirm: true,
        user_metadata: { full_name: parsed.data.fullName },
      });
      if (createError) throw new Error(createError.message);

      if (created.user) {
        await admin
          .from("profiles")
          .update({
            is_active: true,
            role: parsed.data.role,
            full_name: parsed.data.fullName || undefined,
          })
          .eq("id", created.user.id);
      }
    }

    await logActivity(admin, {
      userId: context.userId,
      action: "user.granted",
      entityType: "user",
      entityId: email,
      details: { role: parsed.data.role, created: !existing },
    });

    return Response.json({ ok: true, created: !existing });
  } catch (error) {
    return errorResponse(error);
  }
}
