import { requireAdmin } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/server/admin";

export const dynamic = "force-dynamic";

function badRequest(message: string) {
  return Response.json({ error: message }, { status: 400 });
}

function forbidden(message: string) {
  return Response.json({ error: message }, { status: 403 });
}

export async function GET() {
  try {
    await requireAdmin();
    const admin = createAdminClient();
    const { data } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", "google_service_account_json")
      .maybeSingle();

    return Response.json({ json: (data?.value as string | undefined) ?? "" });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falha." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = (await request.json()) as { json?: string };
    const json = body.json?.trim();

    if (!json) {
      return badRequest("JSON vazio.");
    }

    try {
      const parsed = JSON.parse(json);
      if (parsed.type !== "service_account" || !parsed.client_email || !parsed.private_key) {
        return badRequest("JSON inválido: deve ser uma service account.");
      }
    } catch {
      return badRequest("JSON inválido: não é um JSON válido.");
    }

    const admin = createAdminClient();
    await admin.from("app_settings").upsert({
      key: "google_service_account_json",
      value: json,
      updated_at: new Date().toISOString(),
    });

    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("JWT")) {
      return forbidden(error.message);
    }
    return Response.json({ error: error instanceof Error ? error.message : "Falha." }, { status: 500 });
  }
}
