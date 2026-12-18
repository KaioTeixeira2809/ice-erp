import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  Download,
  Landmark,
  Package,
  Truck,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";

import { CircularGoalRing, ErpComboBarLineChart } from "../../components/Charts";
import { FieldHint } from "../../components/FieldHint";
import { apiRequest, downloadAuthenticatedFile } from "../../lib/api";
import { formatBRL, formatDateBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface DashboardOverview {
  period_start: string;
  period_end: string;
  revenue_today: string;
  revenue_week: string;
  revenue_month: string;
  revenue_period: string;
  orders_count: number;
  bags_sold: string;
  volume_kg_sold: string;
  avg_ticket: string;
  available_balance: string;
  total_received: string;
  total_to_receive: string;
  total_overdue_receivable: string;
  total_paid: string;
  total_to_pay: string;
  contribution_margin: string;
  produced_units_period: string;
  own_stock_5kg: string;
  own_stock_10kg: string;
  third_party_stock_total: string;
  low_stock_products_count: number;
  machines_count: number;
  installed_daily_capacity_kg: string;
  deliveries_done: number;
  deliveries_pending: number;
  deliveries_on_time_pct: string;
  total_capex: string;
  capex_recovered_pct: string;
  weekly_series: { label: string; sales_total: string; inflows: string; outflows: string }[];
}

interface AccountItem {
  id: string;
  name: string;
  account_type: string;
  current_balance: string;
}

interface GoalItem {
  id: string;
  title: string;
  metric_key: string;
  target_value: string;
  realized_value: string;
  achievement_pct: string;
  traffic_light: string;
}

interface TaskItem {
  id: string;
  title: string;
  category: string;
  due_date: string;
  status: string;
}

export function DashboardPage() {
  const { hasPermission } = useAuth();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [drillMetric, setDrillMetric] = useState<{ key: string; title: string } | null>(null);

  const canReports = hasPermission("reports:read");
  const { data: dash, isLoading } = useQuery({
    queryKey: ["dashboard-overview", startDate, endDate],
    queryFn: () => {
      const params = new URLSearchParams();
      if (startDate) params.set("start_date", startDate);
      if (endDate) params.set("end_date", endDate);
      const qs = params.toString() ? `?${params.toString()}` : "";
      return apiRequest<DashboardOverview>(`/reports/dashboard${qs}`);
    },
    enabled: canReports,
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ["finance-accounts"],
    queryFn: () => apiRequest<AccountItem[]>("/finance/accounts"),
    enabled: hasPermission("finance:read"),
  });

  const { data: goals = [] } = useQuery({
    queryKey: ["goals-panel"],
    queryFn: () => apiRequest<GoalItem[]>("/goals"),
    enabled: hasPermission("goals:read"),
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ["operational-tasks"],
    queryFn: () => apiRequest<TaskItem[]>("/operations/tasks"),
    enabled: hasPermission("intelligence:read"),
  });

  const { data: drillRows = [], isFetching: drillLoading } = useQuery({
    queryKey: ["drilldown", drillMetric?.key],
    queryFn: () => apiRequest<Record<string, unknown>[]>(`/reports/drilldown/${drillMetric!.key}`),
    enabled: Boolean(drillMetric),
  });

  if (!canReports) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-[#111827]">
        <p className="text-sm font-semibold">Operação Pronta</p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Use o menu lateral para acessar os módulos do seu perfil.
        </p>
      </div>
    );
  }

  if (isLoading || !dash) {
    return <p className="text-xs text-slate-500">Carregando painel...</p>;
  }

  const revenueGoal = goals.find((g) => g.metric_key === "revenue") ?? goals[0];
  const goalPct = revenueGoal ? Number(revenueGoal.achievement_pct) : Number(dash.capex_recovered_pct);
  const goalTarget = revenueGoal ? Number(revenueGoal.target_value) : Number(dash.total_capex);
  const goalRealized = revenueGoal ? Number(revenueGoal.realized_value) : Number(dash.total_received);
  const goalRemaining = Math.max(0, goalTarget - goalRealized);

  return (
    <div className="space-y-4">
      {/* Filtro e Ação */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-500 dark:text-slate-400">Período:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-md border px-2 py-1 text-xs"
          />
          <span className="text-slate-400">a</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-md border px-2 py-1 text-xs"
          />
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate("");
                setEndDate("");
              }}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
            >
              Limpar
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            void downloadAuthenticatedFile("/reports/export/sales?fmt=xlsx", "vendas-gelo.xlsx")
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.6} />
          Exportar Excel
        </button>
      </div>

      {/* Faixa Superior: 4 Indicadores Principais Clicáveis */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => setDrillMetric({ key: "sales", title: "Vendas Realizadas" })}
          className="rounded-lg border border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
        >
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Faturamento no Período
            <FieldHint text="Soma de todos os pedidos válidos (não cancelados) no período selecionado. Clique para ver a lista." />
          </p>
          <p className="mt-1 text-lg font-bold text-slate-800 dark:text-white">
            {formatBRL(dash.revenue_period)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Hoje: {formatBRL(dash.revenue_today)} • {dash.orders_count} pedidos
          </p>
        </button>

        <button
          type="button"
          onClick={() => setDrillMetric({ key: "receivables", title: "Contas a Receber" })}
          className="rounded-lg border border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
        >
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            A Receber (Em Aberto)
            <FieldHint text="Vendas a prazo ainda não pagas pelos clientes. Não entram no saldo de caixa até a baixa." />
          </p>
          <p className="mt-1 text-lg font-bold text-slate-800 dark:text-white">
            {formatBRL(dash.total_to_receive)}
          </p>
          <p className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-400">
            Vencido: {formatBRL(dash.total_overdue_receivable)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setDrillMetric({ key: "payables", title: "Contas a Pagar" })}
          className="rounded-lg border border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
        >
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            A Pagar (Compromissos)
            <FieldHint text="Despesas e compras de fornecedores em aberto. Clique para detalhar vencimentos." />
          </p>
          <p className="mt-1 text-lg font-bold text-slate-800 dark:text-white">
            {formatBRL(dash.total_to_pay)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Pago no período: {formatBRL(dash.total_paid)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setDrillMetric({ key: "production", title: "Lotes de Produção" })}
          className="rounded-lg border border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
        >
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Estoque de Gelo
            <FieldHint text="Saldo físico atual nas câmaras frias (próprio + revenda de terceiros)." />
          </p>
          <p className="mt-1 text-lg font-bold text-slate-800 dark:text-white">
            {formatNumber(dash.own_stock_5kg)} <span className="text-xs font-normal text-slate-400">(5kg)</span> •{" "}
            {formatNumber(dash.own_stock_10kg)} <span className="text-xs font-normal text-slate-400">(10kg)</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Produzido: {formatNumber(dash.produced_units_period)} un • Revenda: {formatNumber(dash.third_party_stock_total)} un
          </p>
        </button>
      </div>

      {/* Grid Principal 2x2 Estilo ERP Clássico */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 1. Faturamento & Caixa Realizado (Barras + Linha) */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] lg:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
              Faturamento x Recebimentos (Últimos 7 dias)
              <FieldHint text="Barras azuis mostram vendas emitidas no dia; linha laranja mostra dinheiro efetivamente recebido em caixa." />
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Margem: <strong className="text-emerald-600 dark:text-emerald-400">{formatBRL(dash.contribution_margin)}</strong>
            </span>
          </div>
          <ErpComboBarLineChart
            data={dash.weekly_series.map((d) => ({
              label: d.label,
              barValue: Number(d.sales_total),
              lineValue: Number(d.inflows),
            }))}
            barLabel="Vendas"
            lineLabel="Recebido em Caixa"
          />
        </div>

        {/* 2. Disponibilidades (Lista de Contas estilo ERP) */}
        <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] lg:col-span-5">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                <Landmark className="h-3.5 w-3.5 text-blue-600" strokeWidth={1.6} />
                Disponibilidades (Hoje)
                <FieldHint text="Saldos reais confirmados em cada conta financeira. Vendas a prazo não aparecem aqui." />
              </h2>
              <Link
                to="/financeiro"
                className="text-[11px] font-medium text-blue-600 hover:underline dark:text-sky-400"
              >
                Financeiro →
              </Link>
            </div>

            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {accounts.map((acc) => (
                <div key={acc.id} className="flex items-center justify-between py-2">
                  <span className="text-slate-600 dark:text-slate-300">{acc.name}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {formatBRL(acc.current_balance)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs font-bold dark:border-slate-800">
            <span>Total Disponível</span>
            <span className="text-blue-700 dark:text-sky-400">
              {formatBRL(dash.available_balance)}
            </span>
          </div>
        </div>

        {/* 3. Meta Geral / Payback (Anel Circular ERP) */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
              {revenueGoal ? revenueGoal.title : "Recuperação de Investimento (CAPEX)"}
              <FieldHint text="Acompanhamento proporcional da meta principal ou da recuperação do investimento inicial." />
            </h2>
            <Link
              to="/relatorios"
              className="text-[11px] font-medium text-blue-600 hover:underline dark:text-sky-400"
            >
              Ver metas →
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <CircularGoalRing percent={goalPct} label="atingimento" />
            <div className="grid flex-1 grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[11px] text-slate-400">Alvo</p>
                <p className="font-bold">{formatBRL(goalTarget)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Realizado</p>
                <p className="font-bold text-emerald-600 dark:text-emerald-400">
                  {formatBRL(goalRealized)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Falta</p>
                <p className="font-bold text-slate-600 dark:text-slate-300">
                  {formatBRL(goalRemaining)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Payback CAPEX</p>
                <p className="font-bold text-blue-600 dark:text-sky-400">
                  {formatNumber(dash.capex_recovered_pct, 1)}%
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Agenda Operacional & Entregas */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
              <CalendarDays className="h-3.5 w-3.5 text-blue-600" strokeWidth={1.6} />
              Agenda Operacional & Entregas
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Truck className="h-3.5 w-3.5" strokeWidth={1.6} />
                {dash.deliveries_pending} entrega(s) pendente(s) ({formatNumber(dash.deliveries_on_time_pct, 0)}% no prazo)
              </span>
              <span className="inline-flex items-center gap-1">
                <Package className="h-3.5 w-3.5" strokeWidth={1.6} />
                {formatNumber(dash.installed_daily_capacity_kg)} kg/dia
              </span>
            </div>
          </div>

          {tasks.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Nenhuma tarefa operacional agendada.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {tasks.slice(0, 4).map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {t.title}
                    </p>
                    <p className="text-[10px] uppercase text-slate-400">{t.category}</p>
                  </div>
                  <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {formatDateBR(t.due_date)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Drill-down */}
      {drillMetric && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[82vh] w-full max-w-3xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#111827]">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h3 className="text-sm font-bold">{drillMetric.title}</h3>
              <button
                type="button"
                onClick={() => setDrillMetric(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[65vh] overflow-auto p-4">
              {drillLoading ? (
                <p className="text-xs text-slate-400">Carregando...</p>
              ) : drillRows.length === 0 ? (
                <p className="text-xs text-slate-400">Sem registros para este indicador.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-slate-800">
                    <tr>
                      {Object.keys(drillRows[0]).map((col) => (
                        <th key={col} className="px-2.5 py-2">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {drillRows.map((row, idx) => (
                      <tr key={idx}>
                        {Object.values(row).map((val, cIdx) => (
                          <td key={cIdx} className="px-2.5 py-2">
                            {String(val)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
