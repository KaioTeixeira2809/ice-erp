import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, TrendingUp, Wallet } from "lucide-react";

import { PaymentStatusBadge } from "../../components/StatusBadge";
import { apiRequest } from "../../lib/api";
import { formatBRL, formatDateBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

function resolveFinanceBadgeStatus(rawStatus: string, dueDateIso: string): string {
  const s = rawStatus.toLowerCase();
  if (s === "paga" || s === "recebida" || s === "cancelada" || s === "parcial") {
    return s;
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  if (s === "aberta" && dueDateIso < todayIso) {
    return "atrasado";
  }
  return s;
}

interface CashflowSummary {
  total_available_balance: string;
  realized_inflows: string;
  realized_outflows: string;
  net_realized_cashflow: string;
  open_receivables: string;
  overdue_receivables: string;
  open_payables: string;
  overdue_payables: string;
  projected_balance: string;
}

interface Account {
  id: string;
  name: string;
  account_type: string;
  current_balance: string;
}

interface Receivable {
  id: string;
  customer_name: string | null;
  description: string;
  due_date: string;
  original_amount: string;
  remaining_amount: string;
  status: string;
}

interface Payable {
  id: string;
  beneficiary_name: string;
  description: string;
  category_name: string | null;
  due_date: string;
  original_amount: string;
  remaining_amount: string;
  status: string;
}

interface ExpenseCategory {
  id: string;
  name: string;
}

interface Profitability {
  product_id: string;
  product_name: string;
  own_unit_cost: string | null;
  third_party_unit_cost: string | null;
  avg_sale_price: string;
  units_sold: string;
  revenue: string;
  contribution_margin: string;
  margin_pct: string;
  confidence_label: string;
}

interface StrategicSummary {
  total_capex: string;
  monthly_depreciation: string;
  cumulative_net_cash_return: string;
  remaining_to_recover: string;
  recovery_pct: string;
  roi_pct: string;
  estimated_payback_months: string | null;
  payback_status: string;
  fixed_costs_period: string;
  break_even_revenue: string | null;
  data_quality_note: string;
}

export function FinanceAndCapexPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canManage = hasPermission("finance:manage");

  const [tab, setTab] = useState<"cashflow" | "receivables" | "payables" | "capex">("cashflow");
  const [selectedAccountId, setSelectedAccountId] = useState("");

  // Nova Conta a Pagar
  const [payBenef, setPayBenef] = useState("");
  const [payDesc, setPayDesc] = useState("");
  const [payCatId, setPayCatId] = useState("");
  const [payDue, setPayDue] = useState(new Date().toISOString().slice(0, 10));
  const [payAmount, setPayAmount] = useState("");

  // Novo CAPEX
  const [capDesc, setCapDesc] = useState("");
  const [capAmount, setCapAmount] = useState("30000");

  const { data: summary } = useQuery({
    queryKey: ["cashflow-summary"],
    queryFn: () => apiRequest<CashflowSummary>("/finance/cashflow-summary"),
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ["finance-accounts"],
    queryFn: () => apiRequest<Account[]>("/finance/accounts"),
  });

  const { data: receivables = [] } = useQuery({
    queryKey: ["finance-receivables"],
    queryFn: () => apiRequest<Receivable[]>("/finance/receivables"),
  });

  const { data: payables = [] } = useQuery({
    queryKey: ["finance-payables"],
    queryFn: () => apiRequest<Payable[]>("/finance/payables"),
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["expense-categories"],
    queryFn: () => apiRequest<ExpenseCategory[]>("/finance/expense-categories"),
  });

  const { data: profitability = [] } = useQuery({
    queryKey: ["product-profitability"],
    queryFn: () => apiRequest<Profitability[]>("/investments/costing-profitability"),
    enabled: tab === "capex" && hasPermission("costing:read"),
  });

  const { data: strategic } = useQuery({
    queryKey: ["strategic-summary"],
    queryFn: () => apiRequest<StrategicSummary>("/investments/strategic-summary"),
    enabled: tab === "capex" && hasPermission("investments:read"),
  });

  const defaultAccountId = selectedAccountId || accounts[0]?.id || "";

  const settleRec = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: string }) =>
      apiRequest(`/finance/receivables/${id}/settle`, {
        method: "POST",
        body: JSON.stringify({ account_id: defaultAccountId, amount }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance-receivables"] });
      void qc.invalidateQueries({ queryKey: ["finance-accounts"] });
      void qc.invalidateQueries({ queryKey: ["cashflow-summary"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["recent-orders-dash"] });
      void qc.invalidateQueries({ queryKey: ["crm-customers"] });
      void qc.invalidateQueries({ queryKey: ["strategic-summary"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
    },
  });

  const settlePay = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: string }) =>
      apiRequest(`/finance/payables/${id}/settle`, {
        method: "POST",
        body: JSON.stringify({ account_id: defaultAccountId, amount }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance-payables"] });
      void qc.invalidateQueries({ queryKey: ["finance-accounts"] });
      void qc.invalidateQueries({ queryKey: ["cashflow-summary"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["strategic-summary"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
      void qc.invalidateQueries({ queryKey: ["profitability"] });
    },
  });

  const createPayable = useMutation({
    mutationFn: () =>
      apiRequest("/finance/payables", {
        method: "POST",
        body: JSON.stringify({
          beneficiary_name: payBenef,
          description: payDesc,
          expense_category_id: payCatId || null,
          due_date: payDue,
          original_amount: payAmount,
        }),
      }),
    onSuccess: () => {
      setPayBenef("");
      setPayDesc("");
      setPayAmount("");
      void qc.invalidateQueries({ queryKey: ["finance-payables"] });
      void qc.invalidateQueries({ queryKey: ["cashflow-summary"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["strategic-summary"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
    },
  });

  const createCapex = useMutation({
    mutationFn: () =>
      apiRequest("/investments/capex", {
        method: "POST",
        body: JSON.stringify({ description: capDesc, amount: capAmount }),
      }),
    onSuccess: () => {
      setCapDesc("");
      void qc.invalidateQueries({ queryKey: ["strategic-summary"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200/80 bg-white p-1 dark:border-[#242942] dark:bg-[#131626]">
          {[
            ["cashflow", "Fluxo & Contas"],
            ["receivables", "A Receber"],
            ["payables", "A Pagar (OPEX)"],
            ["capex", "Custos, CAPEX & ROI"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key as typeof tab)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === key
                  ? "bg-[#5B5CE6] text-white"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {accounts.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500 dark:text-slate-400">Conta p/ Baixas:</span>
            <select
              value={defaultAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#17182B] dark:border-[#242942] dark:bg-[#131626] dark:text-slate-100"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatBRL(a.current_balance)})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {tab === "cashflow" && summary && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[22px] bg-[#5B5CE6] dark:bg-blue-900 p-5 text-white">
              <p className="text-xs text-white/80">Saldo Realizado Disponível</p>
              <p className="mt-1 text-xs font-semibold">{formatBRL(summary.total_available_balance)}</p>
              <p className="mt-1 text-[11px] text-white/75">
                Projeção futura: {formatBRL(summary.projected_balance)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs text-slate-400 dark:text-slate-400">Entradas Realizadas</p>
              <p className="mt-1 text-xl font-bold text-[#10B981]">
                {formatBRL(summary.realized_inflows)}
              </p>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">
                A receber: {formatBRL(summary.open_receivables)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs text-slate-400 dark:text-slate-400">Saídas Realizadas</p>
              <p className="mt-1 text-xl font-bold text-[#F43F5E]">
                {formatBRL(summary.realized_outflows)}
              </p>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">
                A pagar: {formatBRL(summary.open_payables)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs text-slate-400 dark:text-slate-400">Inadimplência Vencida</p>
              <p className="mt-1 text-xl font-bold text-[#F43F5E]">
                {formatBRL(summary.overdue_receivables)}
              </p>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">
                Pagar vencido: {formatBRL(summary.overdue_payables)}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {accounts.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECECFF] text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300">
                    <Landmark className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-100">{a.name}</p>
                    <p className="text-xs text-slate-400 dark:text-slate-400">{a.account_type}</p>
                  </div>
                </div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-100">{formatBRL(a.current_balance)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "receivables" && (
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <h2 className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">
            <Wallet className="h-4 w-4 text-[#10B981]" />
            Contas a Receber
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-xs">
              <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Descrição / Cliente</th>
                  <th className="px-2.5 py-2">Vencimento</th>
                  <th className="px-2.5 py-2">Em Aberto</th>
                  <th className="px-2.5 py-2">Status</th>
                  {canManage && <th className="px-2.5 py-2 text-right">Baixar</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {receivables.map((r) => (
                  <tr key={r.id}>
                    <td className="px-2.5 py-2">
                      <p className="font-semibold text-slate-700 dark:text-slate-100">{r.description}</p>
                      <p className="text-xs text-slate-400 dark:text-slate-400">{r.customer_name ?? "—"}</p>
                    </td>
                    <td className="px-2.5 py-2 text-xs">{formatDateBR(r.due_date)}</td>
                    <td className="px-2.5 py-2 font-bold">{formatBRL(r.remaining_amount)}</td>
                    <td className="px-2.5 py-2">
                      <PaymentStatusBadge status={resolveFinanceBadgeStatus(r.status, r.due_date)} />
                    </td>
                    {canManage && (
                      <td className="px-2.5 py-2 text-right">
                        {Number(r.remaining_amount) > 0 && r.status !== "cancelada" && (
                          <button
                            type="button"
                            onClick={() => {
                              const val = window.prompt(
                                "Valor recebido (pode ser parcial):",
                                r.remaining_amount,
                              );
                              if (val && Number(val) > 0) {
                                settleRec.mutate({ id: r.id, amount: val });
                              }
                            }}
                            className="rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Receber
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "payables" && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createPayable.mutate();
              }}
              className="grid gap-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] sm:grid-cols-5"
            >
              <input
                required
                placeholder="Favorecido (ex: CEMIG)"
                value={payBenef}
                onChange={(e) => setPayBenef(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Descrição da despesa"
                value={payDesc}
                onChange={(e) => setPayDesc(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <select
                value={payCatId}
                onChange={(e) => setPayCatId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              >
                <option value="">Categoria...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={payDue}
                  onChange={(e) => setPayDue(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2 py-2 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Valor"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-[11px] font-medium text-white"
              >
                Lançar Conta
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">Contas a Pagar</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-xs">
                <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="px-2.5 py-2">Favorecido / Descrição</th>
                    <th className="px-2.5 py-2">Categoria</th>
                    <th className="px-2.5 py-2">Vencimento</th>
                    <th className="px-2.5 py-2">Em Aberto</th>
                    <th className="px-2.5 py-2">Status</th>
                    {canManage && <th className="px-2.5 py-2 text-right">Pagar</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {payables.map((p) => (
                    <tr key={p.id}>
                      <td className="px-2.5 py-2">
                        <p className="font-semibold">{p.beneficiary_name}</p>
                        <p className="text-xs text-slate-400 dark:text-slate-400">{p.description}</p>
                      </td>
                      <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">{p.category_name ?? "—"}</td>
                      <td className="px-2.5 py-2 text-xs">{formatDateBR(p.due_date)}</td>
                      <td className="px-2.5 py-2 font-bold text-[#F43F5E]">
                        {formatBRL(p.remaining_amount)}
                      </td>
                      <td className="px-2.5 py-2">
                        <PaymentStatusBadge status={resolveFinanceBadgeStatus(p.status, p.due_date)} />
                      </td>
                      {canManage && (
                        <td className="px-2.5 py-2 text-right">
                          {Number(p.remaining_amount) > 0 && p.status !== "cancelada" && (
                            <button
                              type="button"
                              onClick={() => {
                                const val = window.prompt(
                                  "Valor pago (pode ser parcial):",
                                  p.remaining_amount,
                                );
                                if (val && Number(val) > 0) {
                                  settlePay.mutate({ id: p.id, amount: val });
                                }
                              }}
                              className="rounded-lg bg-[#F43F5E] px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              Pagar
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "capex" && (
        <div className="space-y-4">
          {strategic && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
                <p className="text-xs text-slate-400 dark:text-slate-400">CAPEX Total Investido</p>
                <p className="mt-1 text-xl font-bold text-slate-700 dark:text-slate-100">
                  {formatBRL(strategic.total_capex)}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">
                  Depreciação/mês: {formatBRL(strategic.monthly_depreciation)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
                <p className="text-xs text-slate-400 dark:text-slate-400">Payback ({strategic.recovery_pct}%)</p>
                <p className="mt-1 text-xl font-bold text-[#10B981]">
                  Falta {formatBRL(strategic.remaining_to_recover)}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">{strategic.payback_status}</p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
                <p className="text-xs text-slate-400 dark:text-slate-400">ROI Acumulado</p>
                <p className="mt-1 text-xl font-bold text-[#5B5CE6]">
                  {formatNumber(strategic.roi_pct, 1)}%
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">
                  Caixa líquido: {formatBRL(strategic.cumulative_net_cash_return)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
                <p className="text-xs text-slate-400 dark:text-slate-400">Ponto de Equilíbrio</p>
                <p className="mt-1 text-xl font-bold text-slate-700 dark:text-slate-100">
                  {strategic.break_even_revenue ? formatBRL(strategic.break_even_revenue) : "Aguardando base"}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">
                  Custos fixos: {formatBRL(strategic.fixed_costs_period)}
                </p>
              </div>
            </div>
          )}

          {hasPermission("investments:manage") && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createCapex.mutate();
              }}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
            >
              <TrendingUp className="h-4 w-4 text-[#5B5CE6]" />
              <input
                required
                placeholder="Descrição CAPEX (ex: Máquinas e Estrutura Inicial)"
                value={capDesc}
                onChange={(e) => setCapDesc(e.target.value)}
                className="min-w-64 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="number"
                step="0.01"
                required
                value={capAmount}
                onChange={(e) => setCapAmount(e.target.value)}
                className="w-36 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-[11px] font-medium text-white"
              >
                Registrar Investimento CAPEX
              </button>
            </form>
          )}

          {/* Comparativo Custo Próprio vs Revenda */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">
              Rentabilidade por Produto (Próprio vs Revenda)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-xs">
                <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="px-2.5 py-2">Produto</th>
                    <th className="px-2.5 py-2">Custo Próprio</th>
                    <th className="px-2.5 py-2">Custo Revenda</th>
                    <th className="px-2.5 py-2">Preço Médio</th>
                    <th className="px-2.5 py-2">Margem %</th>
                    <th className="px-2.5 py-2">Qualidade do Dado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {profitability.map((pr) => (
                    <tr key={pr.product_id}>
                      <td className="px-2.5 py-2 font-bold">{pr.product_name}</td>
                      <td className="px-2.5 py-2">
                        {pr.own_unit_cost ? formatBRL(pr.own_unit_cost) : "—"}
                      </td>
                      <td className="px-2.5 py-2">
                        {pr.third_party_unit_cost ? formatBRL(pr.third_party_unit_cost) : "—"}
                      </td>
                      <td className="px-2.5 py-2">{formatBRL(pr.avg_sale_price)}</td>
                      <td className="px-2.5 py-2 font-bold text-[#10B981]">{pr.margin_pct}%</td>
                      <td className="px-2.5 py-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {pr.confidence_label}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
