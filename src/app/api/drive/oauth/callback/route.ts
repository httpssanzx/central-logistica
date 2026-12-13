import { requireUser, errorResponse } from "@/lib/server/auth";
import {
  exchangeCodeForTokens,
  storeOAuthTokens,
} from "@/lib/server/google-drive";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireUser();

    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const error = url.searchParams.get("error");

    if (error) {
      return new Response(
        `<html><body><h2>Autorizacao negada</h2><p>${error}</p><p>Feche esta aba e tente novamente.</p></body></html>`,
        { headers: { "Content-Type": "text/html" } },
      );
    }

    if (!code) {
      return Response.json({ error: "Codigo de autorizacao ausente." }, { status: 400 });
    }

    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    const redirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI;

    if (!clientId || !clientSecret || !redirectUri) {
      return Response.json(
        { error: "Variaveis OAuth2 do Google nao configuradas (CLIENT_ID, CLIENT_SECRET, REDIRECT_URI)." },
        { status: 500 },
      );
    }

    const tokens = await exchangeCodeForTokens(clientId, clientSecret, redirectUri, code);

    await storeOAuthTokens({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Date.now() + tokens.expires_in * 1000,
      scope: tokens.scope,
    });

    return new Response(
      `<html><body>
        <h2>Google Drive conectado!</h2>
        <p>Voce pode fechar esta aba e voltar para o aplicativo.</p>
        <script>setTimeout(() => window.close(), 3000);</script>
      </body></html>`,
      { headers: { "Content-Type": "text/html" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
