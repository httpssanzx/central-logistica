import type { Handler } from "@netlify/functions";
import { processPendingJobs } from "../../src/lib/server/nfd-processor";

/**
 * Background Function do Netlify.
 * - É agendada a cada minuto via netlify.toml.
 * - Processa a fila real (tabela processing_jobs) por até ~13 minutos,
 *   respeitando o limite de 15 min das Background Functions.
 * - Não altera status apenas visualmente: executa leitura/OCR e grava resultados.
 */
export const handler: Handler = async () => {
  try {
    const result = await processPendingJobs({
      limit: 5,
      timeBudgetMs: 13 * 60 * 1000,
      workerId: `netlify-${Date.now()}`,
    });

    console.log("nfd-worker:", JSON.stringify(result));

    return {
      statusCode: 200,
      body: JSON.stringify(result),
    };
  } catch (error) {
    console.error("nfd-worker falhou:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
      }),
    };
  }
};
