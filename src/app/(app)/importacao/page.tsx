import { PageHeader } from "@/components/ui/page";
import { ImportWorkspace } from "@/components/imports/import-workspace";

export const dynamic = "force-dynamic";
export const metadata = { title: "Importação" };

export default function ImportacaoPage() {
  return (
    <>
      <PageHeader
        title="Importação de dados"
        description="Importe cobranças de planilhas CSV ou Excel com prévia, validação e relatório de erros."
      />
      <ImportWorkspace />
    </>
  );
}
