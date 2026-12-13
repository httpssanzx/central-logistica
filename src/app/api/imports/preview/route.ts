import * as XLSX from "xlsx";
import Papa from "papaparse";
import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  IMPORT_FIELDS,
  mapImportRow,
  matrixToRows,
  suggestMapping,
  type ImportMapping,
} from "@/lib/server/imports";
import { importOriginalToStorage } from "@/lib/server/nfd-processor";
import { logActivity } from "@/lib/server/settings";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 1000;

function decodeText(buffer: Buffer): string {
  const utf8 = new TextDecoder("utf-8").decode(buffer);
  if (utf8.includes("�")) {
    return new TextDecoder("iso-8859-1").decode(buffer);
  }
  return utf8;
}

function parseSpreadsheet(
  buffer: Buffer,
  fileName: string,
): { matrix: unknown[][]; kind: "csv" | "xlsx" } {
  const extension = fileName.split(".").pop()?.toLowerCase();

  if (extension === "csv" || extension === "txt") {
    const text = decodeText(buffer);
    const parsed = Papa.parse<string[]>(text, {
      skipEmptyLines: "greedy",
    });
    const matrix = (parsed.data ?? []).map((row) =>
      Array.isArray(row) ? row : [String(row)],
    );
    return { matrix, kind: "csv" };
  }

  if (extension === "xlsx" || extension === "xls") {
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) throw new Error("A planilha não possui abas.");
    const sheet = workbook.Sheets[firstSheet];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
      blankrows: false,
    });
    return { matrix, kind: "xlsx" };
  }

  throw new Error("Formato não suportado. Envie um arquivo .csv, .xlsx ou .xls.");
}

export async function POST(request: Request) {
  try {
    const context = await requireUser();
    const form = await request.formData();
    const file = form.get("file");

    if (!(file instanceof File)) {
      return Response.json({ error: "Selecione um arquivo CSV ou Excel." }, { status: 400 });
    }
    if (file.size === 0) {
      return Response.json({ error: "O arquivo está vazio." }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return Response.json({ error: "Arquivo acima de 10 MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { matrix } = parseSpreadsheet(buffer, file.name);
    const { headers, rows } = matrixToRows(matrix);

    if (headers.length === 0 || rows.length === 0) {
      return Response.json(
        { error: "Não foi possível identificar cabeçalho e linhas de dados na planilha." },
        { status: 400 },
      );
    }

    const warnings: string[] = [];
    let dataRows = rows;
    if (rows.length > MAX_ROWS) {
      dataRows = rows.slice(0, MAX_ROWS);
      warnings.push(
        `O arquivo possui ${rows.length} linhas; apenas as primeiras ${MAX_ROWS} serão importadas.`,
      );
    }

    const suggestedMapping = suggestMapping(headers);
    let valid = 0;
    let invalid = 0;

    const prepared = dataRows.map((raw, index) => {
      const mapped = mapImportRow(raw, suggestedMapping);
      if (mapped.payload && mapped.errors.length === 0) valid++;
      else invalid++;
      return {
        rowNumber: index + 2,
        raw,
        mapped: mapped.payload ?? {},
        status: mapped.payload && mapped.errors.length === 0 ? "valid" : "invalid",
        errors: mapped.errors,
      };
    });

    const supabase = await createSupabaseServerClient();

    const { data: batch, error: batchError } = await supabase
      .from("import_batches")
      .insert({
        file_name: file.name,
        mime_type: file.type || null,
        kind: "charges",
        status: "preview",
        total_rows: dataRows.length,
        valid_rows: valid,
        invalid_rows: invalid,
        metadata: {
          headers,
          suggested_mapping: suggestedMapping,
          warnings,
          fields: IMPORT_FIELDS,
        },
        created_by: context.userId,
      })
      .select("id")
      .single();

    if (batchError || !batch) {
      throw new Error(`Falha ao criar lote de importação: ${batchError?.message ?? ""}`);
    }
    const batchId = (batch as { id: string }).id;

    for (let start = 0; start < prepared.length; start += 200) {
      const chunk = prepared.slice(start, start + 200);
      const { error } = await supabase.from("import_rows").insert(
        chunk.map((row) => ({
          batch_id: batchId,
          row_number: row.rowNumber,
          raw: row.raw,
          mapped: row.mapped,
          status: row.status,
          errors: row.errors,
        })),
      );
      if (error) throw new Error(`Falha ao gravar prévia: ${error.message}`);
    }

    const preserved = await importOriginalToStorage(
      file.name,
      file.type || "application/octet-stream",
      buffer,
      supabase,
    );

    if (preserved.storagePath) {
      await supabase
        .from("import_batches")
        .update({ storage_path: preserved.storagePath })
        .eq("id", batchId);
      warnings.push("O arquivo original foi preservado no armazenamento.");
    } else if (preserved.warning) {
      warnings.push(preserved.warning);
    }

    await logActivity(supabase, {
      userId: context.userId,
      action: "import.preview",
      entityType: "import_batch",
      entityId: batchId,
      details: { file: file.name, rows: dataRows.length, valid, invalid },
    });

    return Response.json({
      batchId,
      headers,
      suggestedMapping,
      previewRows: prepared.slice(0, 15).map((row) => ({
        rowNumber: row.rowNumber,
        raw: row.raw,
        status: row.status,
        errors: row.errors,
      })),
      stats: { total: dataRows.length, valid, invalid, truncated: rows.length > MAX_ROWS },
      warnings,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
