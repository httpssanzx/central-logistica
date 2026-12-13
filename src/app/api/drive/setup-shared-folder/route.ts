import { requireUser, errorResponse } from "@/lib/server/auth";
import {
  createRootFolder,
  shareFolderWith,
  checkDriveHealth,
} from "@/lib/server/google-drive";
import { resolveDriveConfig } from "@/lib/env";

export const dynamic = "force-dynamic";

interface SetupResult {
  ok: boolean;
  entradaFolderId: string;
  processadosFolderId: string;
  entradaLink: string;
  processadosLink: string;
  message: string;
}

export async function POST() {
  try {
    const context = await requireUser();
    const config = await resolveDriveConfig();

    // Check if current folders are already accessible
    try {
      const health = await checkDriveHealth();
      const entradaOk = health.folders.some((f) => f.key === "entrada" && f.accessible);
      if (entradaOk) {
        return Response.json(
          {
            ok: false,
            message:
              "A pasta de entrada ja esta acessivel. Nao e necessario criar novas pastas.",
          } satisfies Partial<SetupResult>,
          { status: 400 },
        );
      }
    } catch {
      // proceed with setup
    }

    // Create "entrada" folder in service account's root Drive
    const entradaFolder = await createRootFolder("Central Logistica - Entrada");
    await shareFolderWith(entradaFolder.id, context.email, "writer");

    // Create "processados" folder
    const processadosFolder = await createRootFolder("Central Logistica - Processados");
    await shareFolderWith(processadosFolder.id, context.email, "writer");

    const result: SetupResult = {
      ok: true,
      entradaFolderId: entradaFolder.id,
      processadosFolderId: processadosFolder.id,
      entradaLink: `https://drive.google.com/drive/folders/${entradaFolder.id}`,
      processadosLink: `https://drive.google.com/drive/folders/${processadosFolder.id}`,
      message:
        "Pastas criadas e compartilhadas com sucesso! Copie os IDs abaixo e cole nas variaveis de ambiente do Netlify (DRIVE_FOLDER_ENTRADA_ID e DRIVE_FOLDER_PROCESSADOS_ID).",
    };

    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
