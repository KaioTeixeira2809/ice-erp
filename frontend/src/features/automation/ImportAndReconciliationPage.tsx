import { useState, type ChangeEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, FileSpreadsheet, Landmark, XCircle } from "lucide-react";

import { apiRequest, getAccessToken } from "../../lib/api";
import { formatBRL } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface ImportPreviewRow {
  row_number: number;
  data: Record<string, string>;
  valid: boolean;
  error: string | null;
}

interface ImportPreview {
  target: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  rows: ImportPreviewRow[];
}

interface BankLine {
  line_no: number;
  tx_date: string;
  description: string;
  amount: string;
  direction: "inflow" | "outflow";
  matched_description: string | null;
  status: "conciliado" | "pendente";
}

interface Account {
  id: string;
  name: string;
}

export function ImportAndReconciliationPage() {
  const { hasPermission } = useAuth();
  const [target, setTarget] = useState<"customers" | "products">("customers");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const [bankLines, setBankLines] = useState<BankLine[]>([]);
  const [bankAccId, setBankAccId] = useState("");

  const { data: accounts = [] } = useQuery({
    queryKey: ["finance-accounts"],
    queryFn: () => apiRequest<Account[]>("/finance/accounts"),
    enabled: hasPermission("finance:read"),
  });

  const handleSpreadsheetUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMsg(null);
    const form = new FormData();
    form.append("target", target);
    form.append("file", file);

    const res = await fetch("/api/v1/automation/import/preview", {
      method: "POST",
      credentials: "include",
      headers: getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {},
      body: form,
    });
    if (res.ok) {
      setPreview((await res.json()) as ImportPreview);
    }
  };

  const commitImport = useMutation({
    mutationFn: () =>
      apiRequest<{ created: number }>("/automation/import/commit", {
        method: "POST",
        body: JSON.stringify({
          target,
          rows: (preview?.rows ?? []).filter((r) => r.valid).map((r) => r.data),
        }),
      }),
    onSuccess: (res) => {
      setImportMsg(`${res.created} registro(s) importado(s) sem duplicidade.`);
      setPreview(null);
    },
  });

  const handleBankUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/v1/automation/reconciliation/parse", {
      method: "POST",
      credentials: "include",
      headers: getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {},
      body: form,
    });
    if (res.ok) {
      setBankLines((await res.json()) as BankLine[]);
    }
  };

  const commitBankLine = useMutation({
    mutationFn: (line: BankLine) =>
      apiRequest("/automation/reconciliation/commit", {
        method: "POST",
        body: JSON.stringify({
          account_id: bankAccId || accounts[0]?.id,
          tx_date: line.tx_date,
          description: line.description,
          amount: line.amount,
          direction: line.direction,
        }),
      }),
    onSuccess: (_, line) => {
      setBankLines((prev) =>
        prev.map((l) => (l.line_no === line.line_no ? { ...l, status: "conciliado" } : l)),
      );
    },
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Importação de Planilhas */}
        <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white">
            <FileSpreadsheet className="h-4 w-4 text-[#5B5CE6]" />
            Importar Planilha (CSV / Excel) com Validação
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-400">
            Clientes (colunas: nome, tipo, whatsapp, bairro) ou Produtos (sku, nome, preco, peso_kg).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value as "customers" | "products")}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            >
              <option value="customers">Clientes</option>
              <option value="products">Produtos</option>
            </select>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => void handleSpreadsheetUpload(e)}
              className="text-xs"
            />
          </div>
          {importMsg && (
            <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              {importMsg}
            </p>
          )}
          {preview && (
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span>
                  Válidas: <strong className="text-[#10B981]">{preview.valid_rows}</strong> •
                  Inválidas: <strong className="text-[#F43F5E]">{preview.invalid_rows}</strong>
                </span>
                {preview.valid_rows > 0 && (
                  <button
                    type="button"
                    onClick={() => commitImport.mutate()}
                    className="rounded-lg bg-[#5B5CE6] px-3 py-1 font-semibold text-white"
                  >
                    Importar Válidas
                  </button>
                )}
              </div>
              <div className="max-h-48 space-y-1 overflow-y-auto">
                {preview.rows.map((r) => (
                  <div
                    key={r.row_number}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800"
                  >
                    <span className="truncate">
                      L{r.row_number}: {JSON.stringify(r.data)}
                    </span>
                    {r.valid ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                    ) : (
                      <span className="flex items-center gap-1 text-[#F43F5E]">
                        <XCircle className="h-3.5 w-3.5 shrink-0" />
                        {r.error}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Conciliação Bancária OFX / CSV */}
        <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white">
            <Landmark className="h-4 w-4 text-[#10B981]" />
            Conciliação de Extrato Bancário (OFX / CSV)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bankAccId || accounts[0]?.id || ""}
              onChange={(e) => setBankAccId(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input
              type="file"
              accept=".ofx,.csv"
              onChange={(e) => void handleBankUpload(e)}
              className="text-xs"
            />
          </div>
          {bankLines.length > 0 && (
            <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
              {bankLines.map((ln) => (
                <div
                  key={ln.line_no}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {ln.tx_date} • {ln.description}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-400">
                      {ln.matched_description ?? "Não encontrado no caixa interno"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-bold ${
                        ln.direction === "inflow" ? "text-[#10B981]" : "text-[#F43F5E]"
                      }`}
                    >
                      {ln.direction === "inflow" ? "+" : "-"}
                      {formatBRL(ln.amount)}
                    </span>
                    {ln.status === "pendente" && hasPermission("finance:manage") ? (
                      <button
                        type="button"
                        onClick={() => commitBankLine.mutate(ln)}
                        className="rounded bg-[#5B5CE6] px-2 py-1 text-[10px] font-semibold text-white"
                      >
                        Lançar
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold text-[#10B981]">OK</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
