import { requireAdmin, errorResponse } from "@/lib/server/auth";
import { checkDriveHealth } from "@/lib/server/google-drive";
import { hasDriveEnv } from "@/lib/env";

export async function GET() {
  try {
    await requireAdmin();
    if (!hasDriveEnv()) {
      return Response.json({
        ok: false,
        configured: false,
        account: null,
        folders: [],
        errors: [
          "Google Drive não configurado. Defina as variáveis GOOGLE_* e DRIVE_FOLDER_* no ambiente.",
        ],
      });
    }
    return Response.json(await checkDriveHealth());
  } catch (error) {
    return errorResponse(error);
  }
}
