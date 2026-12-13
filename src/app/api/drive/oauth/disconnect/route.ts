import { requireAdmin, errorResponse } from "@/lib/server/auth";
import { clearOAuthTokens } from "@/lib/server/google-drive";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await requireAdmin();
    await clearOAuthTokens();
    return Response.json({ ok: true, message: "Tokens OAuth2 removidos." });
  } catch (error) {
    return errorResponse(error);
  }
}
