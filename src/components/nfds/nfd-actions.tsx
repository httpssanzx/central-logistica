"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, ScanLine, PlayCircle, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function NfdActions() {
  const router = useRouter();
  const { toast } = useToast();
  const [syncing, setSyncing] = React.useState(false);
  const [processing, setProcessing] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/nfds/upload", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        error?: string;
        fileName?: string;
        segment?: string | null;
        queued?: boolean;
      };

      if (!response.ok) throw new Error(data.error ?? "Falha ao enviar arquivo.");

      toast({
        tone: "success",
        title: "NFD enviada",
        description: `${data.fileName ?? "Arquivo"}${data.segment ? ` (${data.segment})` : ""}${
          data.queued ? " · processamento iniciado" : ""
        }.`,
      });

      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Upload não concluído",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function sync() {
    setSyncing(true);
    try {
      const response = await fetch("/api/storage/files?folder=entrada", { method: "GET" });
      const data = (await response.json()) as {
        error?: string;
        listed?: number;
        newDocuments?: number;
        newNfds?: number;
        queued?: number;
        unclassified?: number;
      };
      if (!response.ok) throw new Error(data.error ?? "Falha ao sincronizar o armazenamento.");

      toast({
        tone: "success",
        title: "Armazenamento sincronizado",
        description: `${data.listed ?? 0} PDF(s) na entrada · ${data.newNfds ?? 0} nova(s) NFD(s) · ${data.queued ?? 0} na fila${
          data.unclassified ? ` · ${data.unclassified} sem grupo` : ""
        }.`,
      });

      if ((data.queued ?? 0) > 0) {
        await runWorker(false);
      }
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Sincronização não concluída",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSyncing(false);
    }
  }

  async function runWorker(showToast = true) {
    setProcessing(true);
    try {
      const response = await fetch("/api/worker/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 2, timeBudgetMs: 45_000 }),
      });
      const data = (await response.json()) as {
        error?: string;
        processed?: number;
        failed?: number;
        claimed?: number;
      };
      if (!response.ok) throw new Error(data.error ?? "Falha ao executar a fila.");
      if (showToast) {
        toast({
          tone: data.failed ? "error" : "success",
          title: "Fila processada",
          description: `${data.processed ?? 0} job(s) concluído(s)${
            data.failed ? ` · ${data.failed} falha(s)` : ""
          }.`,
        });
      }
      router.refresh();
    } catch (error) {
      toast({
        tone: "error",
        title: "Processamento não concluído",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        onChange={handleUpload}
        className="hidden"
      />
      <Button variant="primary" onClick={() => fileInputRef.current?.click()} loading={uploading}>
        <Upload className="h-4 w-4" /> Enviar PDF
      </Button>
      <Button variant="secondary" onClick={sync} loading={syncing}>
        <ScanLine className="h-4 w-4" /> Sincronizar armazenamento
      </Button>
      <Button variant="secondary" onClick={() => runWorker()} loading={processing}>
        <PlayCircle className="h-4 w-4" /> Processar fila
      </Button>
      <Button variant="ghost" size="icon" onClick={() => router.refresh()} title="Atualizar">
        <RefreshCw className="h-4 w-4" />
      </Button>
    </div>
  );
}
