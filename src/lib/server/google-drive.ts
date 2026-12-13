import crypto from "node:crypto";
import { resolveDriveConfig, type DriveConfig } from "../env";

/**
 * Cliente mínimo da API oficial do Google Drive (REST v2/v3).
 * Autenticação por service account (JWT RS256), sem expor credenciais.
 * O worker roda em Node, por isso usamos apenas `fetch` + `crypto`.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DRIVE_V3 = "https://www.googleapis.com/drive/v3";
const UPLOAD_V3 = "https://www.googleapis.com/upload/drive/v3";
const UPLOAD_V2 = "https://www.googleapis.com/upload/drive/v2";
const SCOPE = "https://www.googleapis.com/auth/drive";

export class DriveError extends Error {
  status: number;
  details: string;
  constructor(status: number, message: string, details = "") {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  md5Checksum?: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
  trashed?: boolean;
  capabilities?: { canAddChildren?: boolean; canEdit?: boolean };
}

interface TokenCache {
  email: string;
  accessToken: string;
  expiresAt: number;
}

let tokenCache: TokenCache | null = null;

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function getAccessToken(config: DriveConfig): Promise<string> {
  if (
    tokenCache &&
    tokenCache.email === config.email &&
    tokenCache.expiresAt > Date.now() + 60_000
  ) {
    return tokenCache.accessToken;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: config.email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now - 30,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claims}`;

  let signature: string;
  try {
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(unsigned);
    signer.end();
    signature = base64url(signer.sign(config.privateKey));
  } catch {
    throw new DriveError(
      500,
      "Não foi possível assinar o JWT do Google Drive. Verifique a chave privada da service account.",
    );
  }

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new DriveError(
      response.status,
      "Falha ao autenticar no Google Drive. Verifique a service account. Se o dominio bloquear contas externas, use uma Shared Drive e adicione a service account como Membro (Gerenciador).",
      details,
    );
  }

  const data = (await response.json()) as { access_token: string; expires_in: number };
  tokenCache = {
    email: config.email,
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return data.access_token;
}

async function driveRequest(
  config: DriveConfig,
  url: string,
  init: RequestInit = {},
  retry = true,
): Promise<Response> {
  const token = await getAccessToken(config);
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(url, { ...init, headers });

  if (response.status === 401 && retry) {
    tokenCache = null;
    return driveRequest(config, url, init, false);
  }

  if (!response.ok) {
    let details = "";
    try {
      details = await response.text();
    } catch {
      // ignore
    }
    let message = `Google Drive respondeu ${response.status}.`;
    try {
      const parsed = JSON.parse(details) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      // ignore
    }
    throw new DriveError(response.status, message, details.slice(0, 1000));
  }

  return response;
}

export async function driveConfigured(): Promise<boolean> {
  try {
    await resolveDriveConfig();
    return true;
  } catch {
    return false;
  }
}

export async function listPdfFiles(folderId: string): Promise<DriveFileMeta[]> {
  const config = await resolveDriveConfig();
  const files: DriveFileMeta[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      q: `'${folderId.replace(/'/g, "")}' in parents and mimeType = 'application/pdf' and trashed = false`,
      fields:
        "nextPageToken, files(id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,webViewLink,parents)",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const response = await driveRequest(config, `${DRIVE_V3}/files?${params.toString()}`);
    const data = (await response.json()) as {
      files?: DriveFileMeta[];
      nextPageToken?: string;
    };
    files.push(...(data.files ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);

  return files;
}

export async function listFolderFiles(folderId: string): Promise<DriveFileMeta[]> {
  const config = await resolveDriveConfig();
  const params = new URLSearchParams({
    q: `'${folderId.replace(/'/g, "")}' in parents and trashed = false`,
    fields:
      "nextPageToken, files(id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,webViewLink,parents)",
    pageSize: "1000",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  const response = await driveRequest(config, `${DRIVE_V3}/files?${params.toString()}`);
  const data = (await response.json()) as { files?: DriveFileMeta[] };
  return data.files ?? [];
}

export async function getFileMeta(fileId: string): Promise<DriveFileMeta> {
  const config = await resolveDriveConfig();
  const params = new URLSearchParams({
    fields:
      "id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,webViewLink,parents,trashed,capabilities(canAddChildren,canEdit)",
    supportsAllDrives: "true",
  });
  const response = await driveRequest(
    config,
    `${DRIVE_V3}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
  );
  return (await response.json()) as DriveFileMeta;
}

export async function downloadFileBuffer(fileId: string): Promise<Buffer> {
  const config = await resolveDriveConfig();
  const params = new URLSearchParams({ alt: "media", supportsAllDrives: "true" });
  const response = await driveRequest(
    config,
    `${DRIVE_V3}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
  );
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function uploadBuffer(
  name: string,
  mimeType: string,
  buffer: Buffer,
  folderId: string,
): Promise<DriveFileMeta> {
  const config = await resolveDriveConfig();
  const boundary = `central-logistica-${crypto.randomUUID()}`;
  const metadata = { name, parents: [folderId], mimeType };
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    ),
    buffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  const params = new URLSearchParams({
    uploadType: "multipart",
    fields: "id,name,mimeType,size,createdTime,webViewLink,parents",
    supportsAllDrives: "true",
  });

  const response = await driveRequest(config, `${UPLOAD_V3}/files?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Uint8Array(body),
  });
  return (await response.json()) as DriveFileMeta;
}

export async function moveFileToFolder(
  fileId: string,
  targetFolderId: string,
): Promise<void> {
  const config = await resolveDriveConfig();
  const meta = await getFileMeta(fileId);
  const currentParents = meta.parents ?? [];
  const removeParents = currentParents.filter((id) => id !== targetFolderId);

  const params = new URLSearchParams({
    addParents: targetFolderId,
    fields: "id,parents",
    supportsAllDrives: "true",
  });
  if (removeParents.length > 0) params.set("removeParents", removeParents.join(","));

  await driveRequest(config, `${DRIVE_V3}/files/${encodeURIComponent(fileId)}?${params.toString()}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}

export async function moveFileToProcessed(fileId: string): Promise<void> {
  const config = await resolveDriveConfig();
  await moveFileToFolder(fileId, config.processadosFolderId);
}

export async function createRootFolder(name: string): Promise<DriveFileMeta> {
  const config = await resolveDriveConfig();
  const metadata = {
    name,
    mimeType: "application/vnd.google-apps.folder",
    parents: ["root"],
  };
  const body = JSON.stringify(metadata);

  const response = await driveRequest(config, `${DRIVE_V3}/files?supportsAllDrives=true`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return (await response.json()) as DriveFileMeta;
}

export async function shareFolderWith(
  fileId: string,
  userEmail: string,
  role: "writer" | "reader" | "fileOrganizer" = "writer",
): Promise<void> {
  const config = await resolveDriveConfig();
  const body = JSON.stringify({
    type: "user",
    role,
    emailAddress: userEmail,
    sendNotificationEmail: true,
  });

  await driveRequest(config, `${DRIVE_V3}/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

export async function trashFile(fileId: string): Promise<void> {
  const config = await resolveDriveConfig();
  await driveRequest(config, `${DRIVE_V3}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
}

/**
 * Converte um PDF em texto usando o Google Drive (mesma técnica do Apps Script:
 * documento temporário + exportação). Serve como OCR quando o PDF é digitalizado.
 */
export async function convertPdfToText(
  buffer: Buffer,
  fileName: string,
  ocr: boolean,
): Promise<string> {
  const config = await resolveDriveConfig();
  const boundary = `central-logistica-${crypto.randomUUID()}`;
  const parentFolder = config.tempFolderId ?? config.entradaFolderId;
  const metadata = {
    title: `tmp-${fileName}`,
    mimeType: "application/pdf",
    parents: [{ id: parentFolder }],
  };
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`,
    ),
    buffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  const params = new URLSearchParams({
    uploadType: "multipart",
    convert: "true",
    ocr: String(ocr),
    supportsAllDrives: "true",
    supportsTeamDrives: "true",
  });

  const insertResponse = await driveRequest(config, `${UPLOAD_V2}/files?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Uint8Array(body),
  });
  const doc = (await insertResponse.json()) as { id: string };

  try {
    const exportResponse = await driveRequest(
      config,
      `${DRIVE_V3}/files/${encodeURIComponent(doc.id)}/export?mimeType=text%2Fplain`,
    );
    return await exportResponse.text();
  } finally {
    try {
      await trashFile(doc.id);
    } catch (error) {
      console.warn("Falha ao remover documento temporário do Drive:", error);
    }
  }
}

export interface DriveHealth {
  ok: boolean;
  configured: boolean;
  account: { emailAddress?: string; displayName?: string } | null;
  folders: Array<{
    key: "entrada" | "processados" | "temp" | "importacoes";
    id: string;
    name?: string;
    accessible: boolean;
    canAddChildren?: boolean;
    error?: string;
  }>;
  errors: string[];
}

export async function checkDriveHealth(): Promise<DriveHealth> {
  const errors: string[] = [];
  let config: DriveConfig;
  try {
    config = await resolveDriveConfig();
  } catch (error) {
    return {
      ok: false,
      configured: false,
      account: null,
      folders: [],
      errors: [error instanceof Error ? error.message : "Drive não configurado."],
    };
  }

  let account: DriveHealth["account"] = null;
  try {
    const response = await driveRequest(
      config,
      `${DRIVE_V3}/about?fields=user(displayName,emailAddress)`,
    );
    const data = (await response.json()) as {
      user?: { displayName?: string; emailAddress?: string };
    };
    account = data.user ?? null;
  } catch (error) {
    errors.push(
      error instanceof Error
        ? `Conta: ${error.message}`
        : "Falha ao consultar a conta do Google Drive.",
    );
  }

  const folderEntries: Array<{
    key: DriveHealth["folders"][number]["key"];
    id: string | undefined;
  }> = [
    { key: "entrada", id: config.entradaFolderId },
    { key: "processados", id: config.processadosFolderId },
    { key: "temp", id: config.tempFolderId },
    { key: "importacoes", id: config.importacoesFolderId },
  ];

  const folders: DriveHealth["folders"] = [];
  for (const entry of folderEntries) {
    if (!entry.id) continue;
    try {
      const meta = await getFileMeta(entry.id);
      folders.push({
        key: entry.key,
        id: entry.id,
        name: meta.name,
        accessible: true,
        canAddChildren: meta.capabilities?.canAddChildren,
      });
    } catch (error) {
      folders.push({
        key: entry.key,
        id: entry.id,
        accessible: false,
        error: error instanceof Error ? error.message : "Sem acesso.",
      });
      if (error instanceof Error && error.message.includes("not found")) {
        errors.push(`Pasta ${entry.key}: ID invalido ou pasta nao existe.`);
      } else if (error instanceof Error && error.message.includes("not a Google Account")) {
        errors.push(
          `Pasta ${entry.key}: a service account nao pode acessar pastas pessoais. Use uma Shared Drive.`,
        );
      } else {
        errors.push(`Pasta ${entry.key}: acesso negado ou ID invalido.`);
      }
    }
  }

  return {
    ok: errors.length === 0 && folders.every((folder) => folder.accessible),
    configured: true,
    account,
    folders,
    errors,
  };
}

// ============================================================================
// OAuth2 — para contas pessoais do Google Drive
// ============================================================================

const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const OAUTH_SCOPE = "https://www.googleapis.com/auth/drive";

interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope: string;
  token_type: string;
}

interface StoredOAuthTokens {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  scope?: string;
}

let oauthTokenCache: { token: string; expiresAt: number } | null = null;

export function buildOAuthAuthorizeUrl(clientId: string, redirectUri: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: OAUTH_SCOPE,
    access_type: "offline",
    prompt: "consent",
  });
  return `${OAUTH_AUTH_URL}?${params.toString()}`;
}

export async function exchangeCodeForTokens(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
  code: string,
): Promise<OAuthTokens> {
  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      code,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new DriveError(response.status, `Falha ao trocar code por token: ${details}`, details);
  }

  return (await response.json()) as OAuthTokens;
}

export async function refreshOAuthAccessToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string,
): Promise<string> {
  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new DriveError(response.status, `Falha ao renovar token: ${details}`, details);
  }

  const data = (await response.json()) as { access_token: string; expires_in: number };
  oauthTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return data.access_token;
}

export async function getStoredOAuthTokens(): Promise<StoredOAuthTokens | null> {
  try {
    const { createAdminClient } = await import("./admin");
    const admin = createAdminClient();
    const { data } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", "google_oauth_tokens")
      .maybeSingle();

    return (data?.value as StoredOAuthTokens | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function storeOAuthTokens(tokens: StoredOAuthTokens): Promise<void> {
  const { createAdminClient } = await import("./admin");
  const admin = createAdminClient();
  await admin.from("app_settings").upsert({
    key: "google_oauth_tokens",
    value: tokens as unknown as Record<string, unknown>,
    updated_at: new Date().toISOString(),
  });
}

export async function clearOAuthTokens(): Promise<void> {
  const { createAdminClient } = await import("./admin");
  const admin = createAdminClient();
  await admin.from("app_settings").delete().eq("key", "google_oauth_tokens");
}

export async function getOAuthAccessToken(): Promise<string> {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new DriveError(500, "OAuth2 do Google Drive nao configurado. Defina GOOGLE_OAUTH_CLIENT_ID e GOOGLE_OAUTH_CLIENT_SECRET.");
  }

  // Check cache
  if (oauthTokenCache && oauthTokenCache.expiresAt > Date.now() + 60_000) {
    return oauthTokenCache.token;
  }

  // Load stored tokens
  const stored = await getStoredOAuthTokens();
  if (!stored?.refresh_token) {
    throw new DriveError(401, "Nenhuma conexao OAuth2 encontrada. Clique em 'Conectar Google Drive' nas configuracoes.");
  }

  // Refresh if needed
  if (stored.expires_at && stored.expires_at > Date.now() + 60_000 && stored.access_token) {
    oauthTokenCache = { token: stored.access_token, expiresAt: stored.expires_at };
    return stored.access_token;
  }

  const accessToken = await refreshOAuthAccessToken(clientId, clientSecret, stored.refresh_token);
  await storeOAuthTokens({
    ...stored,
    access_token: accessToken,
    expires_at: Date.now() + 3600 * 1000,
  });
  return accessToken;
}

async function oauthDriveRequest(
  url: string,
  init: RequestInit = {},
  retry = true,
): Promise<Response> {
  const accessToken = await getOAuthAccessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  const response = await fetch(url, { ...init, headers });

  if (response.status === 401 && retry) {
    oauthTokenCache = null;
    return oauthDriveRequest(url, init, false);
  }

  if (!response.ok) {
    let details = "";
    try { details = await response.text(); } catch { /* ignore */ }
    let message = `Google Drive respondeu ${response.status}.`;
    try {
      const parsed = JSON.parse(details) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch { /* ignore */ }
    throw new DriveError(response.status, message, details.slice(0, 1000));
  }

  return response;
}

export async function oauthListPdfFiles(folderId: string): Promise<DriveFileMeta[]> {
  const files: DriveFileMeta[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      q: `'${folderId.replace(/'/g, "")}' in parents and mimeType = 'application/pdf' and trashed = false`,
      fields: "nextPageToken, files(id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,webViewLink,parents)",
      pageSize: "1000",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const response = await oauthDriveRequest(`${DRIVE_V3}/files?${params.toString()}`);
    const data = (await response.json()) as { files?: DriveFileMeta[]; nextPageToken?: string };
    files.push(...(data.files ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);

  return files;
}

export async function oauthUploadBuffer(
  name: string,
  mimeType: string,
  buffer: Buffer,
  folderId: string,
): Promise<DriveFileMeta> {
  const boundary = `central-logistica-${crypto.randomUUID()}`;
  const metadata = { name, parents: [folderId], mimeType };
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
    buffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  const params = new URLSearchParams({
    uploadType: "multipart",
    fields: "id,name,mimeType,size,createdTime,webViewLink,parents",
    supportsAllDrives: "true",
  });

  const response = await oauthDriveRequest(`${UPLOAD_V3}/files?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Uint8Array(body),
  });
  return (await response.json()) as DriveFileMeta;
}

export async function oauthMoveFileToFolder(
  fileId: string,
  targetFolderId: string,
): Promise<void> {
  const meta = await oauthGetFileMeta(fileId);
  const currentParents = meta.parents ?? [];
  const removeParents = currentParents.filter((id) => id !== targetFolderId);

  const params = new URLSearchParams({
    addParents: targetFolderId,
    fields: "id,parents",
    supportsAllDrives: "true",
  });
  if (removeParents.length > 0) params.set("removeParents", removeParents.join(","));

  await oauthDriveRequest(`${DRIVE_V3}/files/${encodeURIComponent(fileId)}?${params.toString()}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}

export async function oauthGetFileMeta(fileId: string): Promise<DriveFileMeta> {
  const params = new URLSearchParams({
    fields: "id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,webViewLink,parents,trashed,capabilities(canAddChildren,canEdit)",
    supportsAllDrives: "true",
  });
  const response = await oauthDriveRequest(`${DRIVE_V3}/files/${encodeURIComponent(fileId)}?${params.toString()}`);
  return (await response.json()) as DriveFileMeta;
}

export async function oauthDownloadFileBuffer(fileId: string): Promise<Buffer> {
  const params = new URLSearchParams({ alt: "media", supportsAllDrives: "true" });
  const response = await oauthDriveRequest(`${DRIVE_V3}/files/${encodeURIComponent(fileId)}?${params.toString()}`);
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function oauthTrashFile(fileId: string): Promise<void> {
  await oauthDriveRequest(`${DRIVE_V3}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
}

export async function oauthConvertPdfToText(
  buffer: Buffer,
  fileName: string,
  ocr: boolean,
): Promise<string> {
  const config = await resolveDriveConfig();
  const boundary = `central-logistica-${crypto.randomUUID()}`;
  const parentFolder = config.tempFolderId ?? config.entradaFolderId;
  const metadata = {
    title: `tmp-${fileName}`,
    mimeType: "application/pdf",
    parents: [{ id: parentFolder }],
  };
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`),
    buffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  const params = new URLSearchParams({
    uploadType: "multipart",
    convert: "true",
    ocr: String(ocr),
    supportsAllDrives: "true",
    supportsTeamDrives: "true",
  });

  const insertResponse = await oauthDriveRequest(`${UPLOAD_V2}/files?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Uint8Array(body),
  });
  const doc = (await insertResponse.json()) as { id: string };

  try {
    const exportResponse = await oauthDriveRequest(
      `${DRIVE_V3}/files/${encodeURIComponent(doc.id)}/export?mimeType=text%2Fplain`,
    );
    return await exportResponse.text();
  } finally {
    try { await oauthTrashFile(doc.id); } catch { /* ignore */ }
  }
}

export function hasOAuthConfig(): boolean {
  return Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
}
