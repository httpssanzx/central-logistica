/**
 * Acesso centralizado a variáveis de ambiente.
 * Nenhuma credencial é exposta ao navegador (somente NEXT_PUBLIC_*).
 */

export function env(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

export function hasSupabaseEnv(): boolean {
  return Boolean(
    env("NEXT_PUBLIC_SUPABASE_URL") &&
      env("NEXT_PUBLIC_SUPABASE_ANON_KEY") &&
      env("SUPABASE_SERVICE_ROLE_KEY"),
  );
}

export function requireSupabaseEnv(): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
} {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");
  const missing = [
    !url && "NEXT_PUBLIC_SUPABASE_URL",
    !anonKey && "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
  ].filter(Boolean);

  if (missing.length > 0) {
    throw new Error(
      `Variáveis de ambiente ausentes: ${missing.join(", ")}. Consulte o README.md.`,
    );
  }
  return { url: url!, anonKey: anonKey!, serviceRoleKey: serviceRoleKey! };
}

export function supabasePublicEnv(): { url: string; anonKey: string } {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !anonKey) {
    throw new Error("Supabase não configurado (URL ou anon key ausente).");
  }
  return { url, anonKey };
}

import { createAdminClient } from "./server/admin";

export interface DriveConfig {
  email: string;
  privateKey: string;
  entradaFolderId: string;
  processadosFolderId: string;
  tempFolderId?: string;
  importacoesFolderId?: string;
}

export function hasDriveEnv(): boolean {
  return Boolean(
    (env("GOOGLE_SERVICE_ACCOUNT_JSON") ||
      (env("GOOGLE_SERVICE_ACCOUNT_EMAIL") && env("GOOGLE_PRIVATE_KEY"))) &&
      env("DRIVE_FOLDER_ENTRADA_ID") &&
      env("DRIVE_FOLDER_PROCESSADOS_ID"),
  );
}

function buildDriveConfig(
  email: string,
  privateKey: string,
  entradaFolderId: string,
  processadosFolderId: string,
): DriveConfig {
  const normalizedKey = privateKey
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "")
    .trim();

  if (!normalizedKey.includes("BEGIN") || !normalizedKey.includes("END")) {
    throw new Error(
      "Chave privada do Google Drive em formato inválido. Verifique GOOGLE_PRIVATE_KEY ou GOOGLE_SERVICE_ACCOUNT_JSON.",
    );
  }

  return {
    email,
    privateKey: normalizedKey,
    entradaFolderId,
    processadosFolderId,
    tempFolderId: env("DRIVE_FOLDER_TEMP_ID"),
    importacoesFolderId: env("DRIVE_FOLDER_IMPORTACOES_ID"),
  };
}

export function getDriveConfig(): DriveConfig {
  const entradaFolderId = env("DRIVE_FOLDER_ENTRADA_ID");
  const processadosFolderId = env("DRIVE_FOLDER_PROCESSADOS_ID");

  if (!entradaFolderId || !processadosFolderId) {
    throw new Error(
      "Google Drive não configurado: defina DRIVE_FOLDER_ENTRADA_ID e DRIVE_FOLDER_PROCESSADOS_ID.",
    );
  }

  let email = env("GOOGLE_SERVICE_ACCOUNT_EMAIL") ?? "";
  let privateKey = env("GOOGLE_PRIVATE_KEY") ?? "";

  const json = env("GOOGLE_SERVICE_ACCOUNT_JSON");
  if (json) {
    try {
      const decoded = json.trim().startsWith("{")
        ? json
        : Buffer.from(json, "base64").toString("utf8");
      const parsed = JSON.parse(decoded) as {
        client_email?: string;
        private_key?: string;
      };
      email = parsed.client_email ?? email;
      privateKey = parsed.private_key ?? privateKey;
    } catch {
      throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON inválido (JSON ou base64 inválido).");
    }
  }

  if (!email || !privateKey) {
    throw new Error(
      "Google Drive não configurado: informe GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY ou GOOGLE_SERVICE_ACCOUNT_JSON.",
    );
  }

  return buildDriveConfig(email, privateKey, entradaFolderId, processadosFolderId);
}

/**
 * Async version of getDriveConfig. Tries environment variables first,
 * then falls back to Supabase `app_settings` table (key: google_service_account_json).
 * This allows storing large service account JSON outside of Netlify's 4KB env var limit.
 */
export async function resolveDriveConfig(): Promise<DriveConfig> {
  const entradaFolderId = env("DRIVE_FOLDER_ENTRADA_ID");
  const processadosFolderId = env("DRIVE_FOLDER_PROCESSADOS_ID");

  if (!entradaFolderId || !processadosFolderId) {
    throw new Error(
      "Google Drive não configurado: defina DRIVE_FOLDER_ENTRADA_ID e DRIVE_FOLDER_PROCESSADOS_ID.",
    );
  }

  let email = env("GOOGLE_SERVICE_ACCOUNT_EMAIL") ?? "";
  let privateKey = env("GOOGLE_PRIVATE_KEY") ?? "";

  const json = env("GOOGLE_SERVICE_ACCOUNT_JSON");
  if (json) {
    try {
      const decoded = json.trim().startsWith("{")
        ? json
        : Buffer.from(json, "base64").toString("utf8");
      const parsed = JSON.parse(decoded) as {
        client_email?: string;
        private_key?: string;
      };
      email = parsed.client_email ?? email;
      privateKey = parsed.private_key ?? privateKey;
    } catch {
      throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON inválido (JSON ou base64 inválido).");
    }
  }

  if (!email || !privateKey) {
    // Fallback: read service account from Supabase app_settings
    const client = createAdminClient();
    const { data } = await client
      .from("app_settings")
      .select("value")
      .eq("key", "google_service_account_json")
      .single();

    const dbJson = data?.value as string | undefined;
    if (!dbJson) {
      throw new Error(
        "Google Drive não configurado: informe GOOGLE_SERVICE_ACCOUNT_JSON ou adicione a service account nas Configurações → Integrações.",
      );
    }

    try {
      const parsed = JSON.parse(dbJson) as {
        client_email?: string;
        private_key?: string;
      };
      email = parsed.client_email ?? "";
      privateKey = parsed.private_key ?? "";
    } catch {
      throw new Error("Service account JSON armazenado no banco está em formato inválido.");
    }
  }

  if (!email || !privateKey) {
    throw new Error(
      "Google Drive não configurado: service account incompleta no banco de dados.",
    );
  }

  return buildDriveConfig(email, privateKey, entradaFolderId, processadosFolderId);
}

/**
 * Storage bucket name for PDF files.
 * Create the "pdfs" bucket in Supabase Dashboard → Storage.
 * It should be PRIVATE (authenticated access only via API routes).
 */
export const STORAGE_BUCKET = "pdfs";
