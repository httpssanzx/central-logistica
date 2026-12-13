import { requireAdmin, errorResponse } from "@/lib/server/auth";
import { listPdfs, type StorageFileMeta } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdmin();

    let entradaFiles: StorageFileMeta[] = [];
    let processadosFiles: StorageFileMeta[] = [];

    try {
      entradaFiles = await listPdfs("entrada");
    } catch {
      // bucket may not exist yet
    }

    try {
      processadosFiles = await listPdfs("processados");
    } catch {
      // bucket may not exist yet
    }

    return Response.json({
      ok: true,
      configured: true,
      account: null,
      folders: [
        {
          key: "entrada",
          name: `PDFs na entrada (${entradaFiles.length})`,
          accessible: true,
          canAddChildren: true,
        },
        {
          key: "processados",
          name: `PDFs processados (${processadosFiles.length})`,
          accessible: true,
          canAddChildren: true,
        },
      ],
      errors: [],
    });
  } catch (error) {
    return errorResponse(error);
  }
}
