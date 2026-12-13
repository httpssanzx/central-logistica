import { createAdminClient } from "./admin";

export interface StorageFileMeta {
  name: string;
  id: string | null;
  metadata?: { size?: number; mimetype?: string } | null;
  created_at: string;
  updated_at: string;
  last_accessed_at?: string | null;
}

const BUCKET = "pdfs";

export function getStorageBucket(): string {
  return BUCKET;
}

function storagePath(folder: string, fileName: string): string {
  const safeName = fileName.replace(/[^a-zA-Z0-9_.\-]/g, "_");
  return `${folder}/${Date.now()}-${safeName}`;
}

export async function uploadPdf(
  folder: string,
  fileName: string,
  buffer: Buffer,
): Promise<{ path: string; size: number }> {
  const admin = createAdminClient();
  const path = storagePath(folder, fileName);

  const { error } = await admin.storage
    .from(BUCKET)
    .upload(path, buffer, {
      contentType: "application/pdf",
      upsert: false,
    });

  if (error) {
    throw new Error(`Falha ao enviar PDF para o storage: ${error.message}`);
  }

  return { path, size: buffer.length };
}

export async function downloadPdf(path: string): Promise<Buffer> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BUCKET).download(path);

  if (error || !data) {
    throw new Error(`Falha ao baixar PDF: ${error?.message ?? "arquivo não encontrado"}`);
  }

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function listPdfs(folder: string): Promise<StorageFileMeta[]> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(BUCKET)
    .list(folder, {
      limit: 1000,
      sortBy: { column: "created_at", order: "asc" },
    });

  if (error) {
    throw new Error(`Falha ao listar PDFs: ${error.message}`);
  }

  const pdfFiles = (data ?? []).filter(
    (item) =>
      item.id != null &&
      item.metadata?.mimetype === "application/pdf",
  );
  return pdfFiles as StorageFileMeta[];
}

export async function movePdf(fromPath: string, toFolder: string): Promise<string> {
  const admin = createAdminClient();
  const fileName = fromPath.split("/").pop() ?? fromPath;
  const toPath = storagePath(toFolder, fileName);

  // Copy to new location
  const { error: copyError } = await admin.storage
    .from(BUCKET)
    .copy(fromPath, toPath);

  if (copyError) {
    throw new Error(`Falha ao mover PDF: ${copyError.message}`);
  }

  // Delete old location
  const { error: removeError } = await admin.storage.from(BUCKET).remove([fromPath]);

  if (removeError) {
    console.warn("PDF copiado mas não foi possível remover o original:", removeError.message);
  }

  return toPath;
}

export async function deletePdf(path: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.storage.from(BUCKET).remove([path]);

  if (error) {
    throw new Error(`Falha ao excluir PDF: ${error.message}`);
  }
}

export async function getPdfSignedUrl(path: string, expiresIn = 3600): Promise<string> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, expiresIn);

  if (error || !data.signedUrl) {
    throw new Error(`Falha ao gerar URL: ${error?.message ?? "erro desconhecido"}`);
  }

  return data.signedUrl;
}
