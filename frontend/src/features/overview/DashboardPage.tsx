import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Download, Plus, X } from "lucide-react";
import { Link } from "react-router-dom";

import { CircularGoalRing, ProcfyDivergingChart } from "../../components/Charts";
import { FieldHint } from "../../components/FieldHint";
import { apiRequest, downloadAuthenticatedFile } from "../../lib/api";
import { formatBRL, formatDateBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface DashboardOverview {
  period_start: string;
  period_end: string;
  revenue_today: string;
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
  operating_result_est: string;
  contribution_margin: string;
  produced_units_period: string;
  own_stock_5kg: string;
  own_stock_10kg: string;
  third_party_stock_total: string;
  machines_count: number;
  installed_daily_capacity_kg: string;
  deliveries_done: number;
  deliveries_pending: number;
  deliveries_on_time_pct: string;
  total_capex: string;
  capex_recovered_pct: string;
  weekly_series: { label: string; sales_total: string; inflows: string; outflows: string }[];
}

interface OrderRow {
  id: string;
  order_number: number;
  customer_name: string | null;
  sale_type: string;
  payment_method: string;
  status: string;
  total_amount: string;
  created_at: string;
}

interface AccountItem {
  id: string;
  name: string;
  current_balance: string;
}

interface GoalItem {
  id: string;
  title: string;
  metric_key: string;
  target_value: string;
  realized_value: string;
  achievement_pct: string;
}

interface TaskItem {
  id: string;
  title: string;
  category: string;
  due_date: string;
}

const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export function DashboardPage() {
  const { hasPermission } = useAuth();
  const [monthOffset, setMonthOffset] = useState(0);
  const [activePill, setActivePill] = useState<"orders" | "stock" | "goals">("orders");
  const [drillMetric, setDrillMetric] = useState<{ key: string; title: string } | null>(null);

  const refDate = new Date();
  refDate.setDate(1);
  refDate.setMonth(refDate.getMonth() + monthOffset);
  const periodStart = new Date(refDate.getFullYear(), refDate.getMonth(), 1).toISOString().slice(0, 10);
  const periodEnd = new Date(refDate.getFullYear(), refDate.getMonth() + 1, 0).toISOString().slice(0, 10);
  const monthLabel = `${MONTH_NAMES[refDate.getMonth()]} ${refDate.getFullYear()}`;

  const canReports = hasPermission("reports:read");
  const { data: dash, isLoading } = useQuery({
    queryKey: ["dashboard-overview", periodStart, periodEnd],
    queryFn: () =>
      apiRequest<DashboardOverview>(
        `/reports/dashboard?start_date=${periodStart}&end_date=${periodEnd}`,
      ),
    enabled: canReports,
  });

  const { data: recentOrders = [] } = useQuery({
    queryKey: ["recent-orders-dash"],
    queryFn: () => apiRequest<OrderRow[]>("/sales/orders"),
    enabled: hasPermission("orders:read"),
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
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-center text-xs dark:border-slate-800 dark:bg-[#111623]">
        Use o menu lateral para acessar os módulos liberados ao seu perfil.
      </div>
    );
  }

  if (isLoading || !dash) {
    return <p className="text-xs text-slate-400">Carregando painel...</p>;
  }

  const receivedVal = Number(dash.total_received);
  const expectedRecTotal = receivedVal + Number(dash.total_to_receive);
  const recPct = expectedRecTotal > 0 ? Math.round((receivedVal / expectedRecTotal) * 100) : 100;

  const paidVal = Number(dash.total_paid);
  const expectedPayTotal = paidVal + Number(dash.total_to_pay);
  const payPct = expectedPayTotal > 0 ? Math.round((paidVal / expectedPayTotal) * 100) : 0;

  const netForecast = expectedRecTotal - expectedPayTotal;
  const positiveNet = Number(dash.operating_result_est) >= 0;

  // Mini calendário do mês
  const firstWeekday = (new Date(refDate.getFullYear(), refDate.getMonth(), 1).getDay() + 6) % 7;
  const daysInMonth = new Date(refDate.getFullYear(), refDate.getMonth() + 1, 0).getDate();
  const todayDate = new Date();
  const orderDays = new Set(
    recentOrders
      .filter((o) => o.status !== "cancelado")
      .map((o) => new Date(o.created_at))
      .filter((d) => d.getMonth() === refDate.getMonth() && d.getFullYear() === refDate.getFullYear())
      .map((d) => d.getDate()),
  );
  const taskDays = new Set(
    tasks
      .map((t) => new Date(`${t.due_date}T00:00:00`))
      .filter((d) => d.getMonth() === refDate.getMonth() && d.getFullYear() === refDate.getFullYear())
      .map((d) => d.getDate()),
  );

  return (
    <div className="space-y-3.5">
      {/* Bloco Superior Estilo Procfy: Resultado + 2 Barras | Gráfico Divergente | Saldo Atual */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111623]">
        <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12">
          {/* Esquerda: Resultado + Barras Finas de Progresso */}
          <div className="space-y-3 lg:col-span-5">
            <div>
              <p className="text-[11px] text-slate-400">
                Resultado realizado no período
                <FieldHint text="Diferença entre dinheiro efetivamente recebido e despesas efetivamente pagas no período." />
              </p>
              <p
                className={`text-lg font-semibold ${
                  positiveNet
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-500 dark:text-rose-400"
                }`}
              >
                {formatBRL(dash.operating_result_est)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 text-[11px]">
              <button
                type="button"
                onClick={() => setDrillMetric({ key: "receivables", title: "Contas a Receber" })}
                className="text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Recebimentos</span>
                  <span className="font-semibold text-emerald-600">{recPct}%</span>
                </div>
                <div className="my-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    style={{ width: `${Math.min(100, recPct)}%` }}
                    className="h-full rounded-full bg-emerald-500"
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Recebido</span>
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {formatBRL(dash.total_received)}
                  </span>
                </div>
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Previsto</span>
                  <span>{formatBRL(expectedRecTotal)}</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDrillMetric({ key: "payables", title: "Contas a Pagar" })}
                className="text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Despesas</span>
                  <span className="font-semibold text-rose-500">{payPct}%</span>
                </div>
                <div className="my-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    style={{ width: `${Math.min(100, payPct)}%` }}
                    className="h-full rounded-full bg-rose-500"
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Pago</span>
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {formatBRL(dash.total_paid)}
                  </span>
                </div>
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Previsto</span>
                  <span>{formatBRL(expectedPayTotal)}</span>
                </div>
              </button>
            </div>
          </div>

          {/* Centro: Gráfico Divergente Minimalista */}
          <div className="lg:col-span-4">
            <ProcfyDivergingChart
              data={dash.weekly_series.map((d) => ({
                label: d.label,
                inflow: Number(d.inflows),
                outflow: Number(d.outflows),
              }))}
            />
          </div>

          {/* Direita: Saldo Atual + Conta Principal */}
          <div className="flex flex-col items-start justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800 lg:col-span-3 lg:items-end lg:border-t-0 lg:border-l lg:pl-4 lg:pt-0">
            <div className="lg:text-right">
              <p className="text-[11px] text-slate-400">
                Saldo atual
                <FieldHint text="Soma dos saldos reais em Caixa Físico e Contas Bancárias." />
              </p>
              <p className="text-lg font-semibold text-emerald-600 dark:text-emerald-400">
                {formatBRL(dash.available_balance)}
              </p>
              <p className="text-[10px] text-slate-400">
                Previsto líquido: {formatBRL(netForecast)}
              </p>
            </div>

            <div className="w-full space-y-1 text-[11px] lg:text-right">
              {accounts.map((a) => (
                <div key={a.id} className="flex justify-between gap-2 text-slate-500 dark:text-slate-400">
                  <span>{a.name}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {formatBRL(a.current_balance)}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  void downloadAuthenticatedFile("/reports/export/sales?fmt=xlsx", "vendas-gelo.xlsx")
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Download className="h-3 w-3" strokeWidth={1.5} />
                Excel
              </button>
              <Link
                to="/vendas"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-[#5B5CE6] hover:bg-[#5B5CE6]/5 dark:border-slate-700 dark:text-indigo-400"
              >
                <Plus className="h-3 w-3" strokeWidth={1.5} />
                Venda
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Barra de Pills (Seletor de Mês + Abas estilo Procfy) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMonthOffset((m) => m - 1)}
            className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:text-[#5B5CE6] dark:border-slate-800 dark:bg-[#111623]"
          >
            <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <span className="rounded-full bg-[#5B5CE6] px-3 py-1 text-[11px] font-medium text-white">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => setMonthOffset((m) => m + 1)}
            className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:text-[#5B5CE6] dark:border-slate-800 dark:bg-[#111623]"
          >
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ["orders", "Pedidos recentes"],
            ["stock", "Estoque & Produção"],
            ["goals", "Metas & Payback"],
          ].map(([key, lbl]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActivePill(key as typeof activePill)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                activePill === key
                  ? "bg-[#5B5CE6] text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-slate-800 dark:bg-[#111623] dark:text-slate-400"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Área Principal: Lista Limpa + Calendário Compacto */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111623] lg:col-span-8">
          {activePill === "orders" && (
            <>
              <div className="mb-2.5 flex items-center justify-between">
                <Link
                  to="/vendas"
                  className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-200 py-1.5 text-[11px] font-medium text-slate-500 transition hover:border-[#5B5CE6] hover:text-[#5B5CE6] dark:border-slate-800 dark:text-slate-400"
                >
                  <Plus className="h-3 w-3" />
                  Nova venda / pedido
                </Link>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-2">Data</th>
                      <th className="px-2 py-2">Pedido / Cliente</th>
                      <th className="px-2 py-2">Modalidade</th>
                      <th className="px-2 py-2">Valor</th>
                      <th className="px-2 py-2">Pagamento</th>
                      <th className="py-2 pl-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {recentOrders.slice(0, 7).map((ord) => (
                      <tr key={ord.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="whitespace-nowrap py-2 pr-2 text-slate-500">
                          {formatDateBR(ord.created_at)}
                        </td>
                        <td className="px-2 py-2 font-medium text-slate-700 dark:text-slate-200">
                          <span className="mr-1.5 inline-flex items-center text-emerald-500">
                            <Check className="h-3 w-3" strokeWidth={2} />
                          </span>
                          #{ord.order_number} {ord.customer_name}
                        </td>
                        <td className="px-2 py-2 text-slate-500">{ord.sale_type}</td>
                        <td className="px-2 py-2 font-semibold text-slate-700 dark:text-slate-100">
                          {formatBRL(ord.total_amount)}
                        </td>
                        <td className="px-2 py-2">
                          <span className="rounded-full bg-[#5B5CE6]/10 px-2 py-0.5 text-[10px] font-medium text-[#5B5CE6] dark:text-indigo-300">
                            {ord.payment_method}
                          </span>
                        </td>
                        <td className="py-2 pl-2 text-right text-[10px] font-medium text-slate-500">
                          {ord.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-end gap-4 border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                <span className="text-slate-400">
                  Total período: <strong className="text-slate-700 dark:text-white">{formatBRL(dash.revenue_period)}</strong>
                </span>
                <span className="text-emerald-600">
                  Recebido: <strong>{formatBRL(dash.total_received)}</strong>
                </span>
                <span className="text-slate-500">
                  A receber: <strong>{formatBRL(dash.total_to_receive)}</strong>
                </span>
              </div>
            </>
          )}

          {activePill === "stock" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] text-slate-400">Gelo 5 kg (Próprio)</p>
                <p className="mt-1 text-base font-semibold">{formatNumber(dash.own_stock_5kg)} sacos</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] text-slate-400">Gelo 10 kg (Próprio)</p>
                <p className="mt-1 text-base font-semibold">{formatNumber(dash.own_stock_10kg)} sacos</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] text-slate-400">Revenda Terceiros</p>
                <p className="mt-1 text-base font-semibold">{formatNumber(dash.third_party_stock_total)} sacos</p>
              </div>
              <div className="sm:col-span-3 flex items-center justify-between pt-1 text-[11px] text-slate-500">
                <span>
                  Produção período: <strong>{formatNumber(dash.produced_units_period)}</strong> un • Capacidade:{" "}
                  <strong>{formatNumber(dash.installed_daily_capacity_kg)}</strong> kg/dia
                </span>
                <Link to="/operacao" className="font-medium text-[#5B5CE6] hover:underline">
                  Abrir Operação →
                </Link>
              </div>
            </div>
          )}

          {activePill === "goals" && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <CircularGoalRing
                  percent={goals[0] ? Number(goals[0].achievement_pct) : Number(dash.capex_recovered_pct)}
                  label="meta"
                />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold">{goals[0]?.title ?? "Recuperação CAPEX"}</p>
                  <p className="text-[11px] text-slate-500">
                    CAPEX investido: {formatBRL(dash.total_capex)} ({formatNumber(dash.capex_recovered_pct, 1)}% recuperado)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Entregas no prazo: {formatNumber(dash.deliveries_on_time_pct, 0)}%
                  </p>
                </div>
              </div>
              <Link to="/relatorios" className="text-[11px] font-medium text-[#5B5CE6] hover:underline">
                Ver Curva ABC e Metas →
              </Link>
            </div>
          )}
        </div>

        {/* Calendário Compacto estilo Procfy Mobile */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111623] lg:col-span-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {monthLabel}
              <FieldHint text="Pontos verdes indicam dias com vendas; pontos laranjas indicam tarefas agendadas." />
            </span>
            <span className="text-[10px] text-slate-400">
              {dash.deliveries_pending} entrega(s) aberta(s)
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-slate-400">
            {["S", "T", "Q", "Q", "S", "S", "D"].map((d, idx) => (
              <span key={idx} className="py-1 font-medium">
                {d}
              </span>
            ))}
            {Array.from({ length: firstWeekday }).map((_, idx) => (
              <span key={`empty-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const isToday =
                day === todayDate.getDate() &&
                refDate.getMonth() === todayDate.getMonth() &&
                refDate.getFullYear() === todayDate.getFullYear();
              const hasOrder = orderDays.has(day);
              const hasTask = taskDays.has(day);
              return (
                <div key={day} className="flex flex-col items-center py-0.5">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${
                      isToday
                        ? "bg-[#5B5CE6] font-semibold text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {day}
                  </span>
                  <div className="mt-0.5 flex h-1 gap-0.5">
                    {hasOrder && <span className="h-1 w-2 rounded-full bg-emerald-500" />}
                    {hasTask && <span className="h-1 w-2 rounded-full bg-amber-500" />}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
            <p className="mb-1.5 font-semibold text-slate-600 dark:text-slate-300">
              Compromissos próximos
            </p>
            {tasks.length === 0 ? (
              <p className="text-[11px] text-slate-400">Sem compromissos pendentes.</p>
            ) : (
              <div className="space-y-1">
                {tasks.slice(0, 3).map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate text-slate-600 dark:text-slate-300">{t.title}</span>
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {formatDateBR(t.due_date)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Drill-down */}
      {drillMetric && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="max-h-[80vh] w-full max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#111623]">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
              <h3 className="text-xs font-semibold">{drillMetric.title}</h3>
              <button
                type="button"
                onClick={() => setDrillMetric(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-[65vh] overflow-auto p-4">
              {drillLoading ? (
                <p className="text-xs text-slate-400">Carregando...</p>
              ) : drillRows.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum registro encontrado.</p>
              ) : (
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400 dark:border-slate-800">
                    <tr>
                      {Object.keys(drillRows[0]).map((col) => (
                        <th key={col} className="px-2 py-1.5">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {drillRows.map((row, idx) => (
                      <tr key={idx}>
                        {Object.values(row).map((val, cIdx) => (
                          <td key={cIdx} className="px-2 py-1.5">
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
