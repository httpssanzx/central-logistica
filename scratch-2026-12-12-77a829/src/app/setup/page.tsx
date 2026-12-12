import Link from "next/link";
import { AlertTriangle, ArrowRight, Settings2, Truck } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Configuração inicial" };

const REQUIRED = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "GOOGLE_SERVICE_ACCOUNT_JSON (ou e-mail + chave privada)",
  "DRIVE_FOLDER_ENTRADA_ID",
  "DRIVE_FOLDER_PROCESSADOS_ID",
];

export default function SetupPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-card">
        <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-accent-500 text-white">
          <Truck className="h-5 w-5" />
        </div>
        <div className="mb-2 flex items-center gap-2 text-amber-600">
          <AlertTriangle className="h-4 w-4" />
          <span className="text-xs font-medium">Ambiente ainda não configurado</span>
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Configure as credenciais para iniciar
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          Crie o arquivo <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px]">.env.local</code>{" "}
          a partir de <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px]">.env.example</code>,
          aplique as migrations no Supabase e reinicie o servidor. As instruções completas estão no
          README.
        </p>

        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Settings2 className="h-3.5 w-3.5" /> Variáveis necessárias
          </p>
          <ul className="space-y-1 font-mono text-[11px] text-slate-600">
            {REQUIRED.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-slate-500">
          Depois de configurar, recarregue esta página. Você será direcionado para o login e poderá
          liberar o primeiro administrador na área de Configurações.
        </p>

        <Link
          href="/login"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-accent-500 px-4 py-2 text-sm font-medium text-white hover:bg-accent-600"
        >
          Já configurei — ir para o login
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
