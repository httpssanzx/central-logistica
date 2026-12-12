import { requireUser, errorResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getReportData,
  normalizeReportFilters,
  reportPdfSections,
  reportToCsv,
} from "@/lib/server/reports";
import { generateReportPdf } from "@/lib/server/pdf";

export async function GET(request: Request) {
  try {
    await requireUser();
    const url = new URL(request.url);
    const params: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      params[key] = value;
    });

    const filters = normalizeReportFilters(params);
    const format = url.searchParams.get("format") === "pdf" ? "pdf" : "csv";
    const supabase = await createSupabaseServerClient();
    const data = await getReportData(supabase, filters);

    if (format === "pdf") {
      const pdf = await generateReportPdf({
        title: "Relatório de cobranças",
        subtitle: `Período ${filters.from} a ${filters.to} · gerado em ${new Date().toLocaleString("pt-BR")}`,
        sections: reportPdfSections(data),
      });
      return new Response(Buffer.from(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="relatorio-${filters.from}-a-${filters.to}.pdf"`,
        },
      });
    }

    const csv = reportToCsv(data);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="relatorio-${filters.from}-a-${filters.to}.csv"`,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
