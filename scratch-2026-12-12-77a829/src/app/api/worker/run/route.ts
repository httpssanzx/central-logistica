import { requireUser } from "@/lib/server/auth";
import { processPendingJobs } from "@/lib/server/nfd-processor";

export const maxDuration = 60;

/**
 * Executa um lote curto da fila. Aceita sessão de usuário ativo ou o
 * cabeçalho x-worker-secret com WORKER_SECRET (para chamadas externas).
 */
export async function POST(request: Request) {
  let authorized = false;
  try {
    await requireUser();
    authorized = true;
  } catch {
    authorized = false;
  }

  if (!authorized) {
    const secret = process.env.WORKER_SECRET;
    const provided = request.headers.get("x-worker-secret");
    if (!secret || provided !== secret) {
      return Response.json({ error: "Não autorizado." }, { status: 401 });
    }
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      limit?: unknown;
      timeBudgetMs?: unknown;
    };
    const limit = Math.min(Math.max(Number(body.limit) || 2, 1), 10);
    // Funções síncronas do Netlify têm limite curto; o agendamento longa duração
    // fica na Background Function. Localmente o lote pode usar mais tempo.
    const isNetlify = process.env.NETLIFY === "true";
    const maxBudget = isNetlify ? 8_000 : 55_000;
    const defaultBudget = isNetlify ? 7_000 : 45_000;
    const timeBudgetMs = Math.min(
      Math.max(Number(body.timeBudgetMs) || defaultBudget, 3_000),
      maxBudget,
    );

    const result = await processPendingJobs({ limit, timeBudgetMs });
    return Response.json(result);
  } catch (error) {
    console.error("Falha ao executar worker:", error);
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro inesperado no worker." },
      { status: 500 },
    );
  }
}
