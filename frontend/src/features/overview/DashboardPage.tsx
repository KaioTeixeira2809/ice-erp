import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Download,
  Factory,
  Package,
  ShoppingBag,
  Truck,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";

import { DonutBreakdownChart, GroupedBarChart } from "../../components/Charts";
import { apiRequest, downloadAuthenticatedFile } from "../../lib/api";
import { formatBRL, formatDateTimeBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface DashboardOverview {
  period_start: string;
  period_end: string;
  revenue_today: string;
  revenue_week: string;
  revenue_month: string;
  revenue_year: string;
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
  operating_result_est: string;
  contribution_margin: string;
  produced_units_period: string;
  lost_units_period: string;
  own_stock_5kg: string;
  own_stock_10kg: string;
  third_party_stock_total: string;
  low_stock_products_count: number;
  machines_count: number;
  installed_daily_capacity_kg: string;
  deliveries_done: number;
  deliveries_pending: number;
  deliveries_on_time_pct: string;
  avg_prep_minutes: string;
  avg_transit_minutes: string;
  total_capex: string;
  capex_recovered_pct: string;
  weekly_series: { label: string; sales_total: string; inflows: string; outflows: string }[];
  sales_by_product: { label: string; value: string }[];
  sales_by_customer_type: { label: string; value: string }[];
  expenses_by_category: { label: string; value: string }[];
}

interface RecentOrder {
  id: string;
  order_number: number;
  customer_name: string | null;
  total_amount: string;
  status: string;
  created_at: string;
}

export function DashboardPage() {
  const { hasPermission } = useAuth();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [pieMode, setPieMode] = useState<"product" | "customer" | "expense">("product");
  const [drillMetric, setDrillMetric] = useState<{ key: string; title: string } | null>(null);

  const canReports = hasPermission("reports:read");
  const canOrders = hasPermission("orders:read");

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

  const { data: recentOrders = [] } = useQuery({
    queryKey: ["recent-orders-dash"],
    queryFn: () => apiRequest<RecentOrder[]>("/sales/orders"),
    enabled: canOrders,
  });

  const { data: drillRows = [], isFetching: drillLoading } = useQuery({
    queryKey: ["drilldown", drillMetric?.key],
    queryFn: () => apiRequest<Record<string, unknown>[]>(`/reports/drilldown/${drillMetric!.key}`),
    enabled: Boolean(drillMetric),
  });

  if (!canReports) {
    return (
      <div className="rounded-2xl border border-[#E6EFF5] bg-white p-6 text-center dark:border-slate-800 dark:bg-[#111827]">
        <p className="text-sm font-bold text-[#343C6A] dark:text-white">Acesso Operacional Ativo</p>
        <p className="mt-1 text-xs text-[#718EBF] dark:text-slate-400">
          Utilize o menu lateral para acessar os módulos liberados ao seu perfil.
        </p>
      </div>
    );
  }

  if (isLoading || !dash) {
    return <p className="text-xs text-[#718EBF] dark:text-slate-400">Carregando indicadores...</p>;
  }

  const pieSlices =
    pieMode === "product"
      ? dash.sales_by_product
      : pieMode === "customer"
        ? dash.sales_by_customer_type
        : dash.expenses_by_category;

  return (
    <div className="space-y-4">
      {/* Barra Compacta de Filtros e Ações */}
      <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-[#E6EFF5] bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-[#111827] sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#718EBF] dark:text-slate-400">Período:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-[#DFEAF2] px-2 py-1 text-xs dark:border-slate-700"
          />
          <span className="text-[#718EBF]">—</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-[#DFEAF2] px-2 py-1 text-xs dark:border-slate-700"
          />
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate("");
                setEndDate("");
              }}
              className="rounded-lg bg-[#F5F7FA] px-2 py-1 text-[11px] font-semibold text-[#2D60FF] dark:bg-slate-800 dark:text-sky-400"
            >
              Mês Atual
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {canOrders && (
            <Link
              to="/vendas"
              className="inline-flex items-center gap-1 rounded-lg bg-[#1814F3] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-95"
            >
              + Nova Venda
            </Link>
          )}
          <button
            type="button"
            onClick={() =>
              void downloadAuthenticatedFile("/reports/export/sales?fmt=xlsx", "ice-erp-vendas.xlsx")
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5F7FA] px-3 py-1.5 text-xs font-semibold text-[#343C6A] hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* Linha 1 Compacta: Hero Azul Royal + Card Branco Pareado + Últimas Vendas */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div
          onClick={() => setDrillMetric({ key: "sales", title: "Vendas do Período" })}
          className="cursor-pointer rounded-2xl bg-gradient-to-br from-[#4C49ED] to-[#0A06F4] p-4 text-white shadow-md transition hover:opacity-95 lg:col-span-4"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] text-white/80">Saldo em Caixa</p>
              <p className="mt-0.5 text-xl font-bold tracking-tight">
                {formatBRL(dash.available_balance)}
              </p>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
              <Wallet className="h-4 w-4 text-white" />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-white/70">Faturamento Mês</p>
              <p className="font-semibold">{formatBRL(dash.revenue_month)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-white/70">Hoje</p>
              <p className="font-semibold">{formatBRL(dash.revenue_today)}</p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-white/15 pt-2.5 text-[11px]">
            <span>
              {dash.orders_count} pedidos • {formatNumber(dash.volume_kg_sold, 0)} kg
            </span>
            <span className="inline-flex items-center gap-0.5 font-semibold">
              Detalhar <ArrowUpRight className="h-3 w-3" />
            </span>
          </div>
        </div>

        <div
          onClick={() => setDrillMetric({ key: "production", title: "Lotes de Produção" })}
          className="flex cursor-pointer flex-col justify-between rounded-2xl border border-[#E6EFF5] bg-white p-4 transition hover:border-[#2D60FF]/40 dark:border-slate-800 dark:bg-[#111827] lg:col-span-4"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] text-[#718EBF] dark:text-slate-400">Estoque Atual</p>
              <p className="mt-0.5 text-xl font-bold text-[#343C6A] dark:text-white">
                {formatNumber(Number(dash.own_stock_5kg) + Number(dash.own_stock_10kg))} sacos
              </p>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E7EDFF] text-[#2D60FF] dark:bg-sky-950 dark:text-sky-400">
              <Package className="h-4 w-4" />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[10px] uppercase text-[#718EBF] dark:text-slate-400">Saco 5 kg</p>
              <p className="font-bold text-[#343C6A] dark:text-slate-100">
                {formatNumber(dash.own_stock_5kg)} un
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-[#718EBF] dark:text-slate-400">Saco 10 kg</p>
              <p className="font-bold text-[#343C6A] dark:text-slate-100">
                {formatNumber(dash.own_stock_10kg)} un
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-[#F2F4F7] pt-2.5 text-[11px] text-[#718EBF] dark:border-slate-800 dark:text-slate-400">
            <span>
              Prod: <strong className="text-[#343C6A] dark:text-white">{formatNumber(dash.produced_units_period)}</strong> • Rev:{" "}
              <strong className="text-[#343C6A] dark:text-white">{formatNumber(dash.third_party_stock_total)}</strong>
            </span>
            {dash.low_stock_products_count > 0 && (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-[#FE5C73] dark:bg-rose-950/60">
                {dash.low_stock_products_count} baixo
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E6EFF5] bg-white p-4 dark:border-slate-800 dark:bg-[#111827] lg:col-span-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#718EBF] dark:text-slate-400">
              Últimas Vendas
            </h2>
            <Link
              to="/vendas"
              className="text-[11px] font-semibold text-[#2D60FF] hover:underline dark:text-sky-400"
            >
              Ver todas
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#718EBF] dark:text-slate-500">
              Nenhuma venda registrada.
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentOrders.slice(0, 3).map((ord, i) => (
                <div key={ord.id} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        i === 0
                          ? "bg-[#FFF5D9] text-[#FFBB38] dark:bg-amber-950/60"
                          : i === 1
                            ? "bg-[#E7EDFF] text-[#396AFF] dark:bg-blue-950/60"
                            : "bg-[#DCFAF8] text-[#16DBCC] dark:bg-teal-950/60"
                      }`}
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#343C6A] dark:text-slate-100">
                        #{ord.order_number} {ord.customer_name ?? "Cliente"}
                      </p>
                      <p className="text-[10px] text-[#718EBF] dark:text-slate-400">
                        {formatDateTimeBR(ord.created_at)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-bold ${
                      ord.status === "cancelado" ? "text-[#FE5C73] line-through" : "text-[#16DBAA]"
                    }`}
                  >
                    +{formatBRL(ord.total_amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Linha 2: Mini KPIs Clicáveis */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setDrillMetric({ key: "receivables", title: "Contas a Receber" })}
          className="rounded-2xl border border-[#E6EFF5] bg-white p-3.5 text-left transition hover:border-[#2D60FF] dark:border-slate-800 dark:bg-[#111827]"
        >
          <p className="text-[11px] text-[#718EBF] dark:text-slate-400">A Receber</p>
          <p className="mt-0.5 text-base font-bold text-[#343C6A] dark:text-white">
            {formatBRL(dash.total_to_receive)}
          </p>
          <p className="text-[10px] text-[#FE5C73]">
            Vencido: {formatBRL(dash.total_overdue_receivable)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setDrillMetric({ key: "payables", title: "Contas a Pagar" })}
          className="rounded-2xl border border-[#E6EFF5] bg-white p-3.5 text-left transition hover:border-[#2D60FF] dark:border-slate-800 dark:bg-[#111827]"
        >
          <p className="text-[11px] text-[#718EBF] dark:text-slate-400">A Pagar</p>
          <p className="mt-0.5 text-base font-bold text-[#343C6A] dark:text-white">
            {formatBRL(dash.total_to_pay)}
          </p>
          <p className="text-[10px] text-[#718EBF] dark:text-slate-400">
            Pago: {formatBRL(dash.total_paid)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setDrillMetric({ key: "deliveries", title: "Entregas" })}
          className="rounded-2xl border border-[#E6EFF5] bg-white p-3.5 text-left transition hover:border-[#2D60FF] dark:border-slate-800 dark:bg-[#111827]"
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-[#718EBF] dark:text-slate-400">Entregas</p>
            <Truck className="h-3.5 w-3.5 text-[#2D60FF]" />
          </div>
          <p className="mt-0.5 text-base font-bold text-[#343C6A] dark:text-white">
            {formatNumber(dash.deliveries_on_time_pct, 0)}% no prazo
          </p>
          <p className="text-[10px] text-[#718EBF] dark:text-slate-400">
            {dash.deliveries_pending} pend. • Prep {dash.avg_prep_minutes}m / Rota{" "}
            {dash.avg_transit_minutes}m
          </p>
        </button>

        <div className="rounded-2xl border border-[#E6EFF5] bg-white p-3.5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-[#718EBF] dark:text-slate-400">Recuperação CAPEX</p>
            <TrendingUp className="h-3.5 w-3.5 text-[#16DBAA]" />
          </div>
          <p className="mt-0.5 text-base font-bold text-[#343C6A] dark:text-white">
            {formatNumber(dash.capex_recovered_pct, 1)}%
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F5F7FA] dark:bg-slate-800">
            <div
              style={{ width: `${Math.min(100, Number(dash.capex_recovered_pct))}%` }}
              className="h-full rounded-full bg-[#16DBAA]"
            />
          </div>
        </div>
      </div>

      {/* Linha 3: Gráficos */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E6EFF5] bg-white p-4 dark:border-slate-800 dark:bg-[#111827] lg:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#718EBF] dark:text-slate-400">
              Atividade Semanal (7 Dias)
            </h2>
            <span className="text-[11px] text-[#718EBF] dark:text-slate-400">
              Margem: <strong className="text-[#16DBAA]">{formatBRL(dash.contribution_margin)}</strong>
            </span>
          </div>
          <GroupedBarChart
            data={dash.weekly_series.map((d) => ({
              label: d.label,
              primary: Number(d.sales_total),
              secondary: Number(d.inflows),
            }))}
            primaryLabel="Vendas"
            secondaryLabel="Recebido"
          />
        </div>

        <div className="rounded-2xl border border-[#E6EFF5] bg-white p-4 dark:border-slate-800 dark:bg-[#111827] lg:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#718EBF] dark:text-slate-400">
              Distribuição
            </h2>
            <div className="inline-flex rounded-lg bg-[#F5F7FA] p-0.5 text-[10px] font-semibold dark:bg-slate-800">
              {[
                ["product", "Produtos"],
                ["customer", "Clientes"],
                ["expense", "Despesas"],
              ].map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPieMode(k as typeof pieMode)}
                  className={`rounded-md px-2 py-1 ${
                    pieMode === k
                      ? "bg-white text-[#2D60FF] shadow-xs dark:bg-slate-700 dark:text-sky-400"
                      : "text-[#718EBF] dark:text-slate-400"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <DonutBreakdownChart
            slices={pieSlices.map((s) => ({ label: s.label, value: Number(s.value) }))}
          />
        </div>
      </div>

      {/* Rodapé Capacidade */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E6EFF5] bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center gap-2.5">
          <Factory className="h-4 w-4 text-[#2D60FF]" />
          <span className="font-semibold text-[#343C6A] dark:text-slate-200">
            Capacidade: {formatNumber(dash.installed_daily_capacity_kg)} kg/dia ({dash.machines_count}{" "}
            máq.) • Ticket Médio: {formatBRL(dash.avg_ticket)}
          </span>
        </div>
        <Link
          to="/inteligencia"
          className="font-semibold text-[#2D60FF] hover:underline dark:text-sky-400"
        >
          BI, Curva ABC & Assistente →
        </Link>
      </div>

      {/* Modal Drill-down */}
      {drillMetric && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[82vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-[#E6EFF5] bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between border-b border-[#E6EFF5] px-5 py-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-[#343C6A] dark:text-white">
                {drillMetric.title}
              </h3>
              <button
                type="button"
                onClick={() => setDrillMetric(null)}
                className="rounded-full bg-[#F5F7FA] p-1.5 text-[#718EBF] dark:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[65vh] overflow-auto p-4">
              {drillLoading ? (
                <p className="text-xs text-[#718EBF]">Carregando...</p>
              ) : drillRows.length === 0 ? (
                <p className="text-xs text-[#718EBF]">Nenhum registro encontrado.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E6EFF5] text-[11px] uppercase text-[#718EBF] dark:border-slate-800">
                    <tr>
                      {Object.keys(drillRows[0]).map((col) => (
                        <th key={col} className="px-2.5 py-2">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7] dark:divide-slate-800">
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
