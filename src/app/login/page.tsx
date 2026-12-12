import { Suspense } from "react";
import { CheckCircle2, ShieldCheck, Truck } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";

export const dynamic = "force-dynamic";

export const metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-brand-800 p-12 text-white lg:flex lg:flex-col">
        <div className="absolute inset-0 bg-grid opacity-[0.07]" />
        <div className="absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-accent-400/20 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-brand-400/15 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 backdrop-blur">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold">Central Logística</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-white/50">
              Gestão operacional
            </p>
          </div>
        </div>

        <div className="relative mt-auto mb-auto max-w-lg">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-white/70">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Operação centralizada
          </p>
          <h1 className="text-balance text-4xl font-semibold leading-[1.15] tracking-tight">
            Cobranças, NFDs e documentos em um só lugar.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-white/60">
            Substitua planilhas e scripts por um fluxo único, com processamento real dos
            documentos do Google Drive e histórico de cada operação.
          </p>

          <ul className="mt-10 space-y-3 text-sm text-white/70">
            {[
              "Regras de cobrança e rateio preservadas",
              "NFDs processadas em segundo plano com OCR",
              "Download dos PDFs originais pela própria interface",
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-[11px] text-white/40">
          <ShieldCheck className="h-3.5 w-3.5" />
          Acesso protegido · dados internos
        </div>
      </div>

      <div className="flex items-center justify-center bg-white px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-500 text-white">
              <Truck className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-900">Central Logística</p>
          </div>

          <div className="mb-7">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              Acessar o painel
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Entre com as credenciais liberadas pelo administrador.
            </p>
          </div>

          <Suspense fallback={<div className="h-72" />}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
