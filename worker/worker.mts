/**
 * Worker standalone — executa a fila de processamento de NFDs.
 *
 * Uso:
 *   npm run worker        # loop contínuo (polling a cada 15s)
 *   npm run worker:once   # processa o lote atual e encerra
 *
 * Pode ser hospedado em qualquer serviço que rode Node 22 (Render, Railway,
 * Fly.io, VPS). No Netlify, a função agendada nfd-worker-background cumpre o
 * mesmo papel sem este processo.
 */
import fs from "node:fs";
import path from "node:path";

function loadEnvFiles(): void {
  const files = [".env", ".env.local"];
  for (const file of files) {
    const fullPath = path.join(process.cwd(), file);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) continue;
      const key = match[1];
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      value = value.replace(/\\n/g, "\n");
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

loadEnvFiles();

const { processPendingJobs, syncStorageDocuments } = await import(
  "../src/lib/server/nfd-processor"
);
const { createAdminClient } = await import("../src/lib/server/admin");
const { getBusinessSettings } = await import("../src/lib/server/settings");

const once = process.argv.includes("--once");
let stopping = false;
let lastAutoSync = 0;

process.on("SIGINT", () => {
  console.log("\n[worker] Encerrando após o lote atual...");
  stopping = true;
});
process.on("SIGTERM", () => {
  stopping = true;
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run(): Promise<void> {
  console.log(
    `[worker] Iniciado ${new Date().toISOString()}${once ? " (execução única)" : ""}`,
  );

  while (!stopping) {
    try {
      // Sincronização automática opcional (no máximo a cada 5 minutos).
      if (!once && Date.now() - lastAutoSync > 5 * 60 * 1000) {
        lastAutoSync = Date.now();
        try {
          const admin = createAdminClient();
          const settings = await getBusinessSettings(admin);
          if (settings.nfdAutoSync) {
            const sync = await syncStorageDocuments({ client: admin });
            if (sync.newNfds > 0) {
              console.log(
                `[worker] Armazenamento sincronizado: ${sync.newNfds} nova(s) NFD(s), ${sync.queued} na fila.`,
              );
            }
          }
        } catch (error) {
          console.warn("[worker] Sincronização automática falhou:", error);
        }
      }

      const result = await processPendingJobs({
        limit: 5,
        timeBudgetMs: once ? 9 * 60 * 1000 : 5 * 60 * 1000,
      });

      if (result.claimed > 0) {
        console.log(
          `[worker] jobs=${result.claimed} processados=${result.processed} falhas=${result.failed}`,
        );
        for (const item of result.results.filter((r) => !r.ok)) {
          console.warn(`[worker] job ${item.jobId}: ${item.error}`);
        }
      } else if (!once) {
        console.log(`[worker] Fila vazia ${new Date().toISOString()}`);
      }
    } catch (error) {
      console.error("[worker] Erro no ciclo:", error);
      if (once) process.exitCode = 1;
    }

    if (once) break;
    await sleep(15_000);
  }

  console.log("[worker] Finalizado.");
}

await run();
