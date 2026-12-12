import { z } from "zod";
import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  duplicateKey,
  IMPORT_FIELDS,
  mapImportRow,
  type ImportMapping,
} from "@/lib/server/imports";
import { createCharge } from "@/lib/server/charges-service";
import { logActivity } from "@/lib/server/settings";

export const runtime = "nodejs";
export const maxDuration = 60;

const mappingSchema = z.object({
  nf: z.string().nullable(),
  client: z.string().nullable(),
  type: z.string().nullable(),
  ticket: z.string().nullable(),
  value: z.string().nullable(),
  status: z.string().nullable(),
  issued: z.string().nullable(),
  nhb: z.string().nullable(),
  nhbTicket: z.string().nullable(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireUser();
    const { id } = await params;
    const body = await request.json();
    const parsed = mappingSchema.safeParse(body?.mapping);
    if (!parsed.success) {
      return Response.json({ error: "Mapeamento inválido." }, { status: 400 });
    }
    const mapping = parsed.data as ImportMapping;

    const supabase = await createSupabaseServerClient();
    const { data: batch, error: batchError } = await supabase
      .from("import_batches")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (batchError || !batch) {
      return Response.json({ error: "Lote de importação não encontrado." }, { status: 404 });
    }

    const batchRow = batch as {
      id: string;
      file_name: string;
      status: string;
      metadata: { headers?: string[]; warnings?: string[] };
    };

    if (batchRow.status === "imported") {
      return Response.json({ error: "Este lote já foi importado." }, { status: 409 });
    }

    const headers = Array.isArray(batchRow.metadata?.headers) ? batchRow.metadata.headers : [];
    for (const field of IMPORT_FIELDS) {
      const header = mapping[field.key];
      if (header && !headers.includes(header)) {
        return Response.json(
          { error: `A coluna "${header}" não existe no arquivo.` },
          { status: 400 },
        );
      }
      if (field.required && !header) {
        return Response.json(
          { error: `Mapeie a coluna obrigatória: ${field.label}.` },
          { status: 400 },
        );
      }
    }

    const { data: rowsData, error: rowsError } = await supabase
      .from("import_rows")
      .select("*")
      .eq("batch_id", id)
      .order("row_number", { ascending: true })
      .limit(2000);

    if (rowsError) throw new Error(rowsError.message);
    if (!rowsData || rowsData.length === 0) {
      return Response.json({ error: "O lote não possui linhas." }, { status: 400 });
    }

    const rows = rowsData as Array<{
      id: number;
      row_number: number;
      raw: Record<string, unknown>;
    }>;

    await supabase.from("import_batches").update({ status: "importing" }).eq("id", id);

    // Duplicidades já existentes no banco (mesma NF + tipo + valor).
    const nfSet = new Set<string>();
    for (const row of rows) {
      const mapped = mapImportRow(row.raw, mapping);
      if (mapped.payload) nfSet.add(mapped.payload.nfText.trim());
    }

    const existingKeys = new Set<string>();
    const nfList = [...nfSet].slice(0, 1500);
    for (let start = 0; start < nfList.length; start += 150) {
      const chunk = nfList.slice(start, start + 150);
      const { data: existing } = await supabase
        .from("charges")
        .select("nf_text, type, total_cents")
        .in("nf_text", chunk);
      for (const charge of existing ?? []) {
        const row = charge as { nf_text: string; type: string; total_cents: number };
        existingKeys.add(
          `${row.nf_text.trim().toLowerCase()}|${row.type}|${Number(row.total_cents)}`,
        );
      }
    }

    let imported = 0;
    let duplicates = 0;
    let invalid = 0;
    const errors: Array<{ row: number; message: string }> = [];
    const updates: Array<{
      id: number;
      status: string;
      errors: Array<{ field?: string; message: string }>;
      raw: Record<string, unknown>;
      mapped: Record<string, unknown>;
    }> = [];
    const importedKeys = new Set<string>();

    for (const row of rows) {
      const mapped = mapImportRow(row.raw, mapping);

      if (!mapped.payload || mapped.errors.length > 0) {
        invalid++;
        errors.push({
          row: row.row_number,
          message: mapped.errors.map((error) => error.message).join(" "),
        });
        updates.push({
          id: row.id,
          status: "invalid",
          errors: mapped.errors,
          raw: row.raw,
          mapped: {},
        });
        continue;
      }

      const key = duplicateKey(mapped.payload);
      if (existingKeys.has(key) || importedKeys.has(key)) {
        duplicates++;
        errors.push({
          row: row.row_number,
          message: "Duplicada: já existe cobrança com a mesma NF, tipo e valor.",
        });
        updates.push({
          id: row.id,
          status: "duplicate",
          errors: [
            {
              message: "Já existe uma cobrança com mesma NF, tipo e valor. Registro não importado.",
            },
          ],
          raw: row.raw,
          mapped: mapped.payload as unknown as Record<string, unknown>,
        });
        continue;
      }

      try {
        await createCharge(supabase, context.userId, mapped.payload);
        imported++;
        importedKeys.add(key);
        updates.push({
          id: row.id,
          status: "imported",
          errors: [],
          raw: row.raw,
          mapped: mapped.payload as unknown as Record<string, unknown>,
        });
      } catch (error) {
        invalid++;
        const message = error instanceof Error ? error.message : "Falha ao importar.";
        errors.push({ row: row.row_number, message });
        updates.push({
          id: row.id,
          status: "invalid",
          errors: [{ message }],
          raw: row.raw,
          mapped: mapped.payload as unknown as Record<string, unknown>,
        });
      }
    }

    for (let start = 0; start < updates.length; start += 20) {
      const chunk = updates.slice(start, start + 20);
      await Promise.all(
        chunk.map((update) =>
          supabase
            .from("import_rows")
            .update({
              status: update.status,
              errors: update.errors,
              mapped: update.mapped,
            })
            .eq("id", update.id),
        ),
      );
    }

    await supabase
      .from("import_batches")
      .update({
        status: "imported",
        imported_rows: imported,
        valid_rows: imported,
        invalid_rows: invalid,
        total_rows: rows.length,
        completed_at: new Date().toISOString(),
        metadata: {
          headers,
          mapping,
          warnings: batchRow.metadata?.warnings ?? [],
          errors: errors.slice(0, 100),
          duplicates,
        },
      })
      .eq("id", id);

    await logActivity(supabase, {
      userId: context.userId,
      action: "import.commit",
      entityType: "import_batch",
      entityId: id,
      details: { imported, duplicates, invalid, total: rows.length },
    });

    return Response.json({
      imported,
      duplicates,
      invalid,
      total: rows.length,
      errors: errors.slice(0, 100),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
