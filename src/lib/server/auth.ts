import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface AuthContext {
  userId: string;
  email: string;
  profile: Profile;
}

/** Valida sessão + perfil ativo para uso em Route Handlers. */
export async function requireUser(): Promise<AuthContext> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new HttpError(401, "Sessão expirada. Entre novamente.");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw new HttpError(500, "Falha ao carregar o perfil.");
  if (!profile || !(profile as Profile).is_active) {
    throw new HttpError(403, "Usuário sem autorização de acesso.");
  }

  return {
    userId: user.id,
    email: user.email ?? "",
    profile: profile as Profile,
  };
}

export async function requireAdmin(): Promise<AuthContext> {
  const context = await requireUser();
  if (context.profile.role !== "admin") {
    throw new HttpError(403, "Apenas administradores podem executar esta ação.");
  }
  return context;
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(error);
  const message =
    error instanceof Error ? error.message : "Erro inesperado ao processar a solicitação.";
  return Response.json({ error: message }, { status: 500 });
}
