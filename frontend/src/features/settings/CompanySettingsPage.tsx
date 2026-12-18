import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Save } from "lucide-react";

import { FieldHint } from "../../components/FieldHint";
import { apiRequest } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";

interface CompanySettings {
  id: string;
  company_name: string;
  trade_name: string | null;
  document_number: string | null;
  timezone: string;
  stock_deduction_trigger: "on_dispatch" | "on_confirmation";
  auto_reserve_on_confirmation: boolean;
  allow_negative_stock_with_override: boolean;
  default_costing_method: "weighted_average" | "fifo";
  notes: string | null;
}

export function CompanySettingsPage() {
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission("settings:update");
  const queryClient = useQueryClient();

  const { data: settings, isLoading } = useQuery({
    queryKey: ["company-settings"],
    queryFn: () => apiRequest<CompanySettings>("/settings"),
  });

  const [companyName, setCompanyName] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [trigger, setTrigger] = useState<"on_dispatch" | "on_confirmation">("on_dispatch");
  const [autoReserve, setAutoReserve] = useState(true);
  const [allowNegOverride, setAllowNegOverride] = useState(true);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setCompanyName(settings.company_name);
      setDocumentNumber(settings.document_number ?? "");
      setTrigger(settings.stock_deduction_trigger);
      setAutoReserve(settings.auto_reserve_on_confirmation);
      setAllowNegOverride(settings.allow_negative_stock_with_override);
    }
  }, [settings]);

  const mutation = useMutation({
    mutationFn: () =>
      apiRequest<CompanySettings>("/settings", {
        method: "PATCH",
        body: JSON.stringify({
          company_name: companyName,
          document_number: documentNumber || null,
          stock_deduction_trigger: trigger,
          auto_reserve_on_confirmation: autoReserve,
          allow_negative_stock_with_override: allowNegOverride,
        }),
      }),
    onSuccess: () => {
      setSavedMsg("Configurações salvas e registradas na trilha de auditoria.");
      void queryClient.invalidateQueries({ queryKey: ["company-settings"] });
    },
  });

  const seedDemoMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ status: string; orders_created: number }>("/settings/seed-demo", {
        method: "POST",
      }),
    onSuccess: (res) => {
      setSavedMsg(
        res.status === "seeded"
          ? `Dados de demonstração carregados (${res.orders_created} vendas, clientes, máquinas e financeiro).`
          : "O sistema já possui movimentações cadastradas.",
      );
      void queryClient.invalidateQueries();
    },
  });

  if (isLoading) {
    return <p className="text-xs text-slate-400 dark:text-slate-400">Carregando configurações...</p>;
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    mutation.mutate();
  };

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xs font-semibold text-slate-700 dark:text-slate-100">Configurações da Empresa</h1>
        <p className="text-xs text-slate-400 dark:text-slate-400">
          Regras operacionais de estoque, reserva de pedidos e dados cadastrais centrais.
        </p>
      </div>

      {savedMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
          {savedMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] shadow-xs"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Razão Social / Nome da Empresa
            </label>
            <input
              type="text"
              required
              disabled={!canUpdate}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-100 dark:border-[#242942] dark:disabled:bg-slate-800/60"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">CNPJ</label>
            <input
              type="text"
              disabled={!canUpdate}
              placeholder="00.000.000/0001-00"
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-100 dark:border-[#242942] dark:disabled:bg-slate-800/60"
            />
          </div>
        </div>

        <div className="border-t border-slate-200/80 dark:border-slate-800 pt-4">
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-100">Regras de Estoque e Pedidos</h2>

          <div className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Momento da Baixa Física de Estoque
                <FieldHint text="Define se o gelo sai do saldo físico assim que o pedido é confirmado ou somente ao sair para entrega." />
              </label>
              <select
                disabled={!canUpdate}
                value={trigger}
                onChange={(e) => setTrigger(e.target.value as "on_dispatch" | "on_confirmation")}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-100 dark:border-[#242942] dark:disabled:bg-slate-800/60"
              >
                <option value="on_dispatch">
                  Reservar na confirmação e baixar na expedição/retirada (Recomendado)
                </option>
                <option value="on_confirmation">Baixar imediatamente na confirmação da venda</option>
              </select>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-[#242942]">
              <input
                type="checkbox"
                disabled={!canUpdate}
                checked={autoReserve}
                onChange={(e) => setAutoReserve(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#5B5CE6]"
              />
              <span className="text-xs text-slate-700 dark:text-slate-200">
                <strong className="block text-xs text-slate-700 dark:text-slate-100">
                  Reservar automaticamente pedidos confirmados
                </strong>
                Impede que dois vendedores comprometam o mesmo saldo disponível na câmara fria.
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-[#242942]">
              <input
                type="checkbox"
                disabled={!canUpdate}
                checked={allowNegOverride}
                onChange={(e) => setAllowNegOverride(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#5B5CE6]"
              />
              <span className="text-xs text-slate-700 dark:text-slate-200">
                <strong className="block text-xs text-slate-700 dark:text-slate-100">
                  Permitir exceção controlada de saldo negativo apenas para perfil autorizado
                </strong>
                Bloqueia saldo negativo para operadores comuns e exige permissão específica +
                justificativa quando necessário conciliar depois.
              </span>
            </label>
          </div>
        </div>

        {canUpdate && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => seedDemoMutation.mutate()}
              disabled={seedDemoMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Database className="h-3.5 w-3.5" />
              Carregar Dados Fictícios
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-[#5B5CE6] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
            >
              <Save className="h-3.5 w-3.5" />
              {mutation.isPending ? "Salvando..." : "Salvar Configurações"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
