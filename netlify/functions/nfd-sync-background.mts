import type { Handler } from "@netlify/functions";
import { syncStorageDocuments } from "../../src/lib/server/nfd-processor";
import { getBusinessSettings } from "../../src/lib/server/settings";
import { createAdminClient } from "../../src/lib/server/admin";

/**
 * Sincronização automática da pasta de entrada do Drive.
 * Agendada a cada 5 minutos; só age quando nfd_auto_sync = true.
 * Apenas registra documentos e enfileira jobs — o processamento fica na fila.
 */
export const handler: Handler = async () => {
  try {
    const admin = createAdminClient();
    const settings = await getBusinessSettings(admin);

    if (!settings.nfdAutoSync) {
      return {
        statusCode: 200,
        body: JSON.stringify({ skipped: true, reason: "nfd_auto_sync desativado" }),
      };
    }

    const result = await syncStorageDocuments({ client: admin });
    console.log("nfd-sync:", JSON.stringify(result));

    return { statusCode: 200, body: JSON.stringify(result) };
  } catch (error) {
    console.error("nfd-sync falhou:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
      }),
    };
  }
};
