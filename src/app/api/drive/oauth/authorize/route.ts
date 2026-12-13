import { requireUser, errorResponse } from "@/lib/server/auth";
import { buildOAuthAuthorizeUrl } from "@/lib/server/google-drive";
import { hasDriveEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireUser();

    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
    const redirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI;

    if (!clientId) {
      return Response.json(
        { error: "GOOGLE_OAUTH_CLIENT_ID nao configurado no ambiente." },
        { status: 500 },
      );
    }

    if (!redirectUri) {
      return Response.json(
        { error: "GOOGLE_OAUTH_REDIRECT_URI nao configurado. Defina no Netlify com a URL do callback." },
        { status: 500 },
      );
    }

    const authorizeUrl = buildOAuthAuthorizeUrl(clientId, redirectUri);

    return Response.redirect(authorizeUrl, 302);
  } catch (error) {
    return errorResponse(error);
  }
}
