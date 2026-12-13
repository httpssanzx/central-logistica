import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "./admin";
import {
  convertPdfToText,
  downloadFileBuffer,
  getFileMeta,
  hasOAuthConfig,
  listPdfFiles,
  moveFileToProcessed,
  oauthConvertPdfToText,
  oauthDownloadFileBuffer,
  oauthGetFileMeta,
  oauthListPdfFiles,
  oauthMoveFileToFolder,
  oauthTrashFile,
  trashFile,
  DriveError,
} from "./google-drive";
import { getDriveConfig } from "../env";
import {
  classifyNfdGroup,
  extractNfdData,
  issueDateToIso,
  nfdNeedsOcr,
  normalizeClientName,
  normalizeNfdNumber,
  validateNfdExtraction,
  type NfdExtractedData,
  type NfdGroup,
} from "../core/nfd";
import { getBusinessSettings, logActivity } from "./settings";

const PDF_WORKER_TYPES = new Set(["nfd.process"]);

interface JobRow {
  id: string;
  type: string;
  status: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
  locked_by: string | null;
}

interface NfdRow {
  id: string;
  document_id: string;
  segment: NfdGroup;
  status: string;
  normalized_nfd: string | null;
}

interface DocumentRow {
  id: string;
  drive_file_id: string;
  name: string;
  status: string;
}

export interface ProcessResult {
  jobId: string;
  ok: boolean;
  error?: string;
}

export interface DrainResult {
  claimed: number;
  processed: number;
  failed: number;
  results: ProcessResult[];
}

/** Try a service-account operation, fall back to OAuth2 if it fails and OAuth is configured. */
async function withOAuthFallback<T>(
  saFn: () => Promise<T>,
  oauthFn: () => Promise<T>,
  context = "operacao",
): Promise<T> {
  try {
    return await saFn();
  } catch (error) {
    if (hasOAuthConfig()) {
      console.warn(`Service account falhou para ${context}, tentando OAuth2...`);
      return await oauthFn();
    }
    throw error;
  }
}

async function extractLocalPdfText(buffer: Buffer): Promise<string> {
  try {
    const module = await import("pdf-parse/lib/pdf-parse.js");
    const parser = (module as unknown as { default: (b: Buffer) => Promise<{ text: string }> })
      .default;
    const result = await parser(buffer);
    return result.text ?? "";
  } catch (error) {
    console.warn("pdf-parse não conseguiu ler o arquivo:", error);
    return "";
  }
}

async function extractTextSmart(
  buffer: Buffer,
  fileName: string,
): Promise<{ text: string; source: string; warnings: string[] }> {
  const warnings: string[] = [];
  let text = await extractLocalPdfText(buffer);
  let source = "texto";

  if (!nfdNeedsOcr(text)) return { text, source, warnings };

  try {
    const converted = await withOAuthFallback(
      () => convertPdfToText(buffer, fileName, false),
      () => oauthConvertPdfToText(buffer, fileName, false),
      "conversao Drive",
    );
    if (!nfdNeedsOcr(converted)) {
      return { text: converted, source: "conversao_drive", warnings };
    }
    text = converted || text;
    source = "conversao_drive";
  } catch (error) {
    warnings.push(
      `Conversão no Drive falhou: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  try {
    const ocrText = await withOAuthFallback(
      () => convertPdfToText(buffer, fileName, true),
      () => oauthConvertPdfToText(buffer, fileName, true),
      "OCR Drive",
    );
    if (!nfdNeedsOcr(ocrText)) {
      return { text: ocrText, source: "ocr_drive", warnings };
    }
    text = ocrText || text;
    source = "ocr_drive";
  } catch (error) {
    warnings.push(`OCR no Drive falhou: ${error instanceof Error ? error.message : String(error)}`);
  }

  return { text, source, warnings };
}

async function addNfdEvent(
  admin: SupabaseClient,
  nfdId: string,
  jobId: string | null,
  status: string,
  message: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await admin.from("nfd_processing_events").insert({
      nfd_id: nfdId,
      job_id: jobId,
      status,
      message,
      details,
    });
  } catch (error) {
    console.error("Falha ao registrar evento da NFD:", error);
  }
}

async function completeJob(
  admin: SupabaseClient,
  jobId: string,
  errorMessage?: string,
): Promise<void> {
  await admin
    .from("processing_jobs")
    .update({
      status: errorMessage ? "failed" : "done",
      last_error: errorMessage ?? null,
      finished_at: new Date().toISOString(),
      locked_at: null,
      locked_by: null,
    })
    .eq("id", jobId);
}

async function failJob(
  admin: SupabaseClient,
  job: JobRow,
  errorMessage: string,
): Promise<{ willRetry: boolean }> {
  const attempts = Number(job.attempts) || 1;
  const maxAttempts = Number(job.max_attempts) || 3;
  const willRetry = attempts < maxAttempts;
  const delaySeconds = willRetry ? Math.min(30 * attempts, 300) : 0;

  await admin
    .from("processing_jobs")
    .update({
      status: willRetry ? "pending" : "failed",
      available_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
      last_error: errorMessage.slice(0, 2000),
      locked_at: null,
      locked_by: null,
      finished_at: willRetry ? null : new Date().toISOString(),
    })
    .eq("id", job.id);

  return { willRetry };
}

async function updateDocumentStatus(
  admin: SupabaseClient,
  documentId: string,
  status: string,
  extra: Record<string, unknown> = {},
): Promise<void> {
  await admin
    .from("documents")
    .update({ status, ...extra, updated_at: new Date().toISOString() })
    .eq("id", documentId);
}

async function moveToProcessedSafe(
  admin: SupabaseClient,
  nfdId: string,
  jobId: string,
  fileId: string,
  documentId: string,
): Promise<void> {
  try {
    await withOAuthFallback(
      () => moveFileToProcessed(fileId),
      () => {
        const config = getDriveConfig();
        return oauthMoveFileToFolder(fileId, config.processadosFolderId);
      },
      "mover para processados",
    );
    await admin
      .from("documents")
      .update({
        folder_kind: "processados",
        drive_folder_id: getDriveConfig().processadosFolderId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", documentId);
  } catch (error) {
    await addNfdEvent(
      admin,
      nfdId,
      jobId,
      "aviso",
      "Não foi possível mover o PDF para a pasta de processados.",
      { error: error instanceof Error ? error.message : String(error) },
    );
  }
}

async function upsertClient(
  admin: SupabaseClient,
  data: NfdExtractedData,
): Promise<string | null> {
  const name = data.client.trim();
  if (!name) return null;
  const nameNormalized = normalizeClientName(name);
  if (!nameNormalized) return null;

  const uf = data.uf && data.uf.length === 2 ? data.uf : null;
  const { data: client, error } = await admin
    .from("clients")
    .upsert(
      { name, name_normalized: nameNormalized, uf },
      { onConflict: "name_normalized" },
    )
    .select("id")
    .single();

  if (error) {
    console.warn("Falha ao registrar cliente:", error.message);
    return null;
  }
  return (client as { id: string }).id;
}

async function findDuplicate(
  admin: SupabaseClient,
  segment: NfdGroup,
  normalized: string,
  currentNfdId: string,
): Promise<{ id: string; nfd_number: string | null } | null> {
  const { data } = await admin
    .from("nfds")
    .select("id, nfd_number")
    .eq("segment", segment)
    .eq("normalized_nfd", normalized)
    .neq("id", currentNfdId)
    .neq("status", "duplicado")
    .limit(1)
    .maybeSingle();

  return (data as { id: string; nfd_number: string | null } | null) ?? null;
}

async function processExtractionResult(
  admin: SupabaseClient,
  job: JobRow,
  nfd: NfdRow,
  document: DocumentRow,
  extracted: NfdExtractedData,
  text: string,
  source: string,
  warnings: string[],
): Promise<void> {
  const validation = validateNfdExtraction(extracted);
  const clientId = await upsertClient(admin, extracted);
  const issueDate = issueDateToIso(extracted.issueDate);
  const normalized = normalizeNfdNumber(extracted.nfd);

  const baseUpdate: Record<string, unknown> = {
    nfd_number: extracted.nfd || null,
    normalized_nfd: normalized || null,
    issue_date: issueDate,
    value_cents: extracted.valueCents,
    client_id: clientId,
    client_name: extracted.client || null,
    uf: extracted.uf && extracted.uf.length === 2 ? extracted.uf : null,
    nfo_number: extracted.nfo || null,
    occurrence: extracted.occurrence || null,
    extraction_source: source,
    raw_text: text.slice(0, 200_000),
    processed_at: new Date().toISOString(),
  };

  if (normalized) {
    const duplicate = await findDuplicate(admin, nfd.segment, normalized, nfd.id);
    if (duplicate) {
      await admin
        .from("nfds")
        .update({
          ...baseUpdate,
          status: "duplicado",
          duplicate_of: duplicate.id,
          review_notes: `NFD duplicada de ${duplicate.nfd_number ?? duplicate.id}.`,
        })
        .eq("id", nfd.id);

      await addNfdEvent(
        admin,
        nfd.id,
        job.id,
        "duplicado",
        `NFD ${extracted.nfd} já existia no grupo ${nfd.segment}.`,
        { duplicate_of: duplicate.id },
      );
      await updateDocumentStatus(admin, document.id, "duplicado");
      await moveToProcessedSafe(admin, nfd.id, job.id, document.drive_file_id, document.id);
      await completeJob(admin, job.id);
      return;
    }
  }

  const status = validation.needsReview ? "revisao" : "processado";
  const update = {
    ...baseUpdate,
    status,
    duplicate_of: null,
    review_notes: validation.needsReview ? validation.issues.join(" ") : null,
    reviewed_by: null,
    reviewed_at: null,
  };

  const { error } = await admin.from("nfds").update(update).eq("id", nfd.id);

  if (error) {
    if (error.code === "23505") {
      // Corrida: outro processo cadastrou a mesma NFD primeiro.
      const duplicate = await findDuplicate(admin, nfd.segment, normalized, nfd.id);
      if (duplicate) {
        await admin
          .from("nfds")
          .update({
            ...baseUpdate,
            status: "duplicado",
            duplicate_of: duplicate.id,
          })
          .eq("id", nfd.id);
        await addNfdEvent(admin, nfd.id, job.id, "duplicado", "NFD duplicada detectada.");
        await updateDocumentStatus(admin, document.id, "duplicado");
        await moveToProcessedSafe(admin, nfd.id, job.id, document.drive_file_id, document.id);
        await completeJob(admin, job.id);
        return;
      }
    }
    throw new Error(`Falha ao salvar NFD: ${error.message}`);
  }

  await addNfdEvent(
    admin,
    nfd.id,
    job.id,
    status,
    validation.needsReview
      ? `Revisão manual necessária: ${validation.issues.join(" ")}`
      : `NFD ${extracted.nfd} processada com sucesso.`,
    {
      warnings,
      extraction_source: source,
      value_cents: extracted.valueCents,
    },
  );

  await updateDocumentStatus(admin, document.id, status);
  await moveToProcessedSafe(admin, nfd.id, job.id, document.drive_file_id, document.id);
  await completeJob(admin, job.id);
}

async function processNfdJob(admin: SupabaseClient, job: JobRow): Promise<void> {
  const payload = job.payload ?? {};
  const nfdId = typeof payload.nfdId === "string" ? payload.nfdId : null;
  const fileIdFromPayload = typeof payload.fileId === "string" ? payload.fileId : null;

  if (!nfdId) {
    await completeJob(admin, job.id, "Job sem nfdId no payload.");
    return;
  }

  const { data: nfdData, error: nfdError } = await admin
    .from("nfds")
    .select("id, document_id, segment, status, normalized_nfd")
    .eq("id", nfdId)
    .single();

  if (nfdError || !nfdData) {
    await completeJob(admin, job.id, "NFD não encontrada.");
    return;
  }
  const nfd = nfdData as NfdRow;

  const { data: docData, error: docError } = await admin
    .from("documents")
    .select("id, drive_file_id, name, status")
    .eq("id", nfd.document_id)
    .single();

  if (docError || !docData) {
    await completeJob(admin, job.id, "Documento da NFD não encontrado.");
    return;
  }
  const document = docData as DocumentRow;
  const fileId = fileIdFromPayload ?? document.drive_file_id;

  await admin.from("nfds").update({ status: "processando" }).eq("id", nfd.id);
  await updateDocumentStatus(admin, document.id, "processando");
  await addNfdEvent(admin, nfd.id, job.id, "processando", "Leitura do PDF iniciada.");

  const buffer = await withOAuthFallback(
    () => downloadFileBuffer(fileId),
    () => oauthDownloadFileBuffer(fileId),
    "download do PDF",
  );
  if (buffer.length === 0) {
    throw new Error("Arquivo do Drive retornou vazio.");
  }

  const { text, source, warnings } = await extractTextSmart(buffer, document.name);
  const extracted = extractNfdData(text);

  if (nfdNeedsOcr(text)) {
    await admin
      .from("nfds")
      .update({
        status: "revisao",
        raw_text: text.slice(0, 200_000),
        processed_at: new Date().toISOString(),
        review_notes:
          "Não foi possível extrair texto legível do PDF (mesmo com OCR). Confira o arquivo manualmente.",
        extraction_source: source,
      })
      .eq("id", nfd.id);

    await addNfdEvent(
      admin,
      nfd.id,
      job.id,
      "revisao",
      "Texto insuficiente após OCR; encaminhado para revisão manual.",
      { warnings },
    );
    await updateDocumentStatus(admin, document.id, "revisao");
    await moveToProcessedSafe(admin, nfd.id, job.id, document.drive_file_id, document.id);
    await completeJob(admin, job.id);
    return;
  }

  await processExtractionResult(admin, job, nfd, document, extracted, text, source, warnings);
}

export async function processPendingJobs(options: {
  limit?: number;
  timeBudgetMs?: number;
  workerId?: string;
  client?: SupabaseClient;
} = {}): Promise<DrainResult> {
  const admin = options.client ?? createAdminClient();
  const workerId =
    options.workerId ?? `worker-${crypto.randomUUID().slice(0, 8)}`;
  const limit = options.limit ?? 5;
  const deadline =
    typeof options.timeBudgetMs === "number"
      ? Date.now() + options.timeBudgetMs
      : Number.POSITIVE_INFINITY;

  // Recupera jobs travados há mais de 10 minutos.
  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  await admin
    .from("processing_jobs")
    .update({
      status: "pending",
      locked_at: null,
      locked_by: null,
      available_at: new Date().toISOString(),
      last_error: "Recuperado automaticamente após tempo limite.",
    })
    .eq("status", "running")
    .lt("locked_at", cutoff);

  const { data: claimed, error } = await admin.rpc("claim_processing_jobs", {
    p_worker: workerId,
    p_limit: limit,
  });

  if (error) {
    throw new Error(
      `Falha ao reservar jobs da fila (a migration da fila foi aplicada?): ${error.message}`,
    );
  }

  const jobs = (claimed ?? []) as JobRow[];
  const results: ProcessResult[] = [];
  let processed = 0;
  let failed = 0;

  for (let index = 0; index < jobs.length; index++) {
    const job = jobs[index];

    if (Date.now() > deadline) {
      // Devolve à fila os jobs reservados que não serão executados agora.
      for (const pending of jobs.slice(index)) {
        await admin
          .from("processing_jobs")
          .update({
            status: "pending",
            attempts: Math.max(0, Number(pending.attempts) - 1),
            locked_at: null,
            locked_by: null,
            available_at: new Date().toISOString(),
          })
          .eq("id", pending.id)
          .eq("locked_by", workerId);
      }
      break;
    }

    if (!PDF_WORKER_TYPES.has(job.type)) {
      await completeJob(admin, job.id, `Tipo de job não suportado por este worker: ${job.type}`);
      failed++;
      results.push({ jobId: job.id, ok: false, error: "Tipo não suportado." });
      continue;
    }

    try {
      await processNfdJob(admin, job);
      processed++;
      results.push({ jobId: job.id, ok: true });
    } catch (error) {
      failed++;
      const message = error instanceof Error ? error.message : String(error);
      const { willRetry } = await failJob(admin, job, message);

      const payloadNfdId =
        typeof job.payload?.nfdId === "string" ? (job.payload.nfdId as string) : null;
      if (payloadNfdId) {
        await admin
          .from("nfds")
          .update({ status: willRetry ? "aguardando" : "falhou" })
          .eq("id", payloadNfdId);
        await addNfdEvent(
          admin,
          payloadNfdId,
          job.id,
          willRetry ? "reagendado" : "falhou",
          message,
          { attempts: job.attempts, will_retry: willRetry },
        );
      }
      results.push({ jobId: job.id, ok: false, error: message });
    }
  }

  return {
    claimed: jobs.length,
    processed,
    failed,
    results,
  };
}

export interface SyncResult {
  ok: true;
  listed: number;
  newDocuments: number;
  newNfds: number;
  queued: number;
  skipped: number;
  unclassified: number;
}

export async function syncDriveDocuments(options: {
  actorId?: string | null;
  client?: SupabaseClient;
} = {}): Promise<SyncResult> {
  const admin = options.client ?? createAdminClient();
  const config = getDriveConfig();
  const files = await withOAuthFallback(
    () => listPdfFiles(config.entradaFolderId),
    () => oauthListPdfFiles(config.entradaFolderId),
    "listar PDFs do Drive",
  );

  let newDocuments = 0;
  let newNfds = 0;
  let queued = 0;
  let skipped = 0;
  let unclassified = 0;

  for (const file of files) {
    const segment = classifyNfdGroup(file.name);
    const { data: existing } = await admin
      .from("documents")
      .select("id, category, status")
      .eq("drive_file_id", file.id)
      .maybeSingle();

    let documentId: string | null = (existing as { id: string } | null)?.id ?? null;

    if (!documentId) {
      const { data: inserted, error: insertError } = await admin
        .from("documents")
        .insert({
          drive_file_id: file.id,
          drive_folder_id: file.parents?.[0] ?? config.entradaFolderId,
          name: file.name,
          mime_type: file.mimeType,
          size_bytes: file.size ? Number(file.size) : null,
          checksum: file.md5Checksum ?? null,
          category: segment ? "nfd" : "outro",
          folder_kind: "entrada",
          drive_created_at: file.createdTime ?? null,
          drive_modified_at: file.modifiedTime ?? null,
          web_view_link: file.webViewLink ?? null,
          status: segment ? "aguardando" : "nao_classificado",
        })
        .select("id")
        .single();

      if (insertError || !inserted) {
        skipped++;
        continue;
      }
      documentId = (inserted as { id: string }).id;
      newDocuments++;
    } else {
      skipped++;
    }

    if (!segment) {
      unclassified++;
      await logActivity(admin, {
        userId: options.actorId ?? null,
        action: "drive.documento_nao_classificado",
        entityType: "document",
        entityId: documentId,
        details: { fileName: file.name },
      });
      continue;
    }

    const { data: existingNfd } = await admin
      .from("nfds")
      .select("id, status")
      .eq("document_id", documentId)
      .maybeSingle();

    if (existingNfd) {
      continue;
    }

    const { data: nfd, error: nfdError } = await admin
      .from("nfds")
      .insert({
        document_id: documentId,
        segment,
        status: "aguardando",
      })
      .select("id")
      .single();

    if (nfdError || !nfd) {
      console.error("Falha ao criar NFD:", nfdError);
      skipped++;
      continue;
    }

    newNfds++;
    const nfdId = (nfd as { id: string }).id;

    const { error: queueError } = await admin.rpc("enqueue_job", {
      p_type: "nfd.process",
      p_payload: { nfdId, documentId, fileId: file.id },
      p_dedupe_key: `nfd:${nfdId}`,
      p_priority: 0,
    });

    if (queueError) {
      console.error("Falha ao enfileirar NFD:", queueError);
    } else {
      queued++;
    }
  }

  await logActivity(admin, {
    userId: options.actorId ?? null,
    action: "drive.sincronizado",
    entityType: "drive",
    details: {
      listed: files.length,
      newDocuments,
      newNfds,
      queued,
      unclassified,
    },
  });

  return {
    ok: true,
    listed: files.length,
    newDocuments,
    newNfds,
    queued,
    skipped,
    unclassified,
  };
}

export async function reprocessNfd(
  nfdId: string,
  actorId: string | null,
  client?: SupabaseClient,
): Promise<{ jobId: string | null }> {
  const admin = client ?? createAdminClient();
  const { data: nfd, error } = await admin
    .from("nfds")
    .select("id, document_id, segment, status")
    .eq("id", nfdId)
    .single();

  if (error || !nfd) throw new Error("NFD não encontrada.");
  const row = nfd as { id: string; document_id: string; status: string };

  const { data: document } = await admin
    .from("documents")
    .select("id, drive_file_id")
    .eq("id", row.document_id)
    .single();

  if (!document) throw new Error("Documento da NFD não encontrado.");
  const doc = document as { id: string; drive_file_id: string };

  if (row.status === "processando") {
    throw new Error("Esta NFD já está em processamento.");
  }

  await admin
    .from("nfds")
    .update({
      status: "aguardando",
      duplicate_of: null,
      review_notes: null,
      processed_at: null,
    })
    .eq("id", nfdId);

  await admin
    .from("documents")
    .update({ status: "aguardando" })
    .eq("id", doc.id);

  await addNfdEvent(admin, nfdId, null, "aguardando", "Reprocessamento solicitado.", {
    actor_id: actorId,
  });

  const { data: jobId, error: queueError } = await admin.rpc("enqueue_job", {
    p_type: "nfd.process",
    p_payload: { nfdId, documentId: doc.id, fileId: doc.drive_file_id },
    p_dedupe_key: `nfd:${nfdId}`,
    p_priority: 10,
  });

  if (queueError) throw new Error(`Falha ao enfileirar: ${queueError.message}`);

  await logActivity(admin, {
    userId: actorId,
    action: "nfd.reprocessar",
    entityType: "nfd",
    entityId: nfdId,
    details: {},
  });

  return { jobId: (jobId as string | null) ?? null };
}

export async function importOriginalToDrive(
  fileName: string,
  mimeType: string,
  buffer: Buffer,
  client?: SupabaseClient,
): Promise<{ driveFileId: string | null; warning?: string }> {
  const admin = client ?? createAdminClient();
  try {
    const config = getDriveConfig();
    const folderId = config.importacoesFolderId;
    if (!folderId) {
      return {
        driveFileId: null,
        warning:
          "DRIVE_FOLDER_IMPORTACOES_ID não configurado; o arquivo original não foi enviado ao Drive.",
      };
    }
    const { uploadBuffer, oauthUploadBuffer } = await import("./google-drive");
    const uploaded = await withOAuthFallback(
      () => uploadBuffer(fileName, mimeType, buffer, folderId),
      () => oauthUploadBuffer(fileName, mimeType, buffer, folderId),
      "upload para Drive",
    );
    await admin.from("documents").insert({
      drive_file_id: uploaded.id,
      drive_folder_id: folderId,
      name: fileName,
      mime_type: mimeType,
      size_bytes: buffer.length,
      category: "importacao",
      folder_kind: "importacoes",
      drive_created_at: uploaded.createdTime ?? null,
      web_view_link: uploaded.webViewLink ?? null,
      status: "arquivado",
    });
    return { driveFileId: uploaded.id };
  } catch (error) {
    return {
      driveFileId: null,
      warning: `Não foi possível preservar o arquivo no Drive: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
}

export async function getDriveFileSafe(fileId: string): Promise<Buffer | null> {
  try {
    return await downloadFileBuffer(fileId);
  } catch (error) {
    if (error instanceof DriveError && error.status === 404) return null;
    throw error;
  }
}

export async function getFileMetaSafe(fileId: string) {
  try {
    return await getFileMeta(fileId);
  } catch {
    return null;
  }
}

export { getBusinessSettings };
