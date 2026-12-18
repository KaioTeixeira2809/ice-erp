import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Factory,
  Landmark,
  ShoppingBag,
  ShoppingCart,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import {
  ExpensesComparisonChart,
  LossesTrendChart,
  ProcfyDivergingChart,
  SalesGoalChart,
} from "../../components/Charts";
import { FieldHint } from "../../components/FieldHint";
import { OperationalStatusBadge, PaymentStatusBadge } from "../../components/StatusBadge";
import { apiRequest, downloadAuthenticatedFile } from "../../lib/api";
import { formatBRL, formatDateBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";
import { useQuickSale } from "../sales/QuickSaleContext";

interface DailySalesPoint {
  date_iso: string;
  label: string;
  sales_total: string;
  cumulative_sales: string;
  auto_daily_goal: string | null;
  cumulative_goal: string | null;
}

interface ExpenseSeriesPoint {
  label: string;
  realized_paid: string;
  committed: string;
  estimated: string;
}

interface LossSeriesPoint {
  label: string;
  lost_qty: string;
  lost_cost: string;
}

interface DashboardOverview {
  period_start: string;
  period_end: string;
  prev_period_start: string;
  prev_period_end: string;
  revenue_today: string;
  revenue_month: string;
  revenue_period: string;
  prev_revenue: string;
  revenue_delta_pct: string | null;
  orders_count: number;
  prev_orders_count: number;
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
  opex_period: string;
  prev_opex: string;
  opex_delta_pct: string | null;
  opex_estimated_period: string;
  opex_estimate_note: string;
  capex_period: string;
  capex_count_period: number;
  capex_count_total: number;
  prev_capex: string;
  capex_delta_pct: string | null;
  total_capex: string;
  capex_recovered_pct: string;
  produced_units_period: string;
  lost_units_period: string;
  prev_lost_units: string;
  losses_cost_period: string;
  losses_pct: string;
  losses_limit_pct: string | null;
  own_stock_5kg: string;
  own_stock_10kg: string;
  third_party_stock_total: string;
  machines_count: number;
  installed_daily_capacity_kg: string;
  deliveries_done: number;
  deliveries_pending: number;
  deliveries_on_time_pct: string;
  has_sufficient_goal_history: boolean;
  auto_daily_goal_avg: string | null;
  auto_daily_goal_source: string;
  weekly_series: { label: string; sales_total: string; inflows: string; outflows: string }[];
  daily_sales_series: DailySalesPoint[];
  expenses_series: ExpenseSeriesPoint[];
  losses_series: LossSeriesPoint[];
  losses_by_sector: { label: string; value: string }[];
}

interface CalendarDayMarker {
  date_iso: string;
  day: number;
  sales_count: number;
  sales_total: string;
  deliveries_count: number;
  tasks_count: number;
  expenses_count: number;
  occurrences_count: number;
}

interface DaySummary {
  target_date: string;
  sales_total: string;
  sales_count: number;
  receipts_total: string;
  expenses_total: string;
  production_qty: string;
  deliveries_total: number;
  deliveries_done: number;
  pending_orders_count: number;
  occurrences_count: number;
  highlights: string[];
}

interface OrderRow {
  id: string;
  order_number: number;
  customer_name: string | null;
  sale_type: string;
  payment_method: string;
  payment_status: string;
  status: string;
  total_amount: string;
  created_at: string;
}

interface CompanySettings {
  company_name: string;
  trade_name: string | null;
}

type PeriodPreset =
  | "today"
  | "yesterday"
  | "last_7"
  | "last_30"
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "this_year"
  | "custom";

const PRESET_OPTIONS: { id: PeriodPreset; label: string }[] = [
  { id: "today", label: "Hoje" },
  { id: "yesterday", label: "Ontem" },
  { id: "last_7", label: "Últimos 7 dias" },
  { id: "last_30", label: "Últimos 30 dias" },
  { id: "this_month", label: "Este mês" },
  { id: "last_month", label: "Mês anterior" },
  { id: "this_quarter", label: "Este trimestre" },
  { id: "this_year", label: "Este ano" },
  { id: "custom", label: "Personalizado" },
];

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

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function computePresetRange(preset: PeriodPreset): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  switch (preset) {
    case "today": {
      const iso = toIsoDate(now);
      return { start: iso, end: iso };
    }
    case "yesterday": {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      const iso = toIsoDate(d);
      return { start: iso, end: iso };
    }
    case "last_7": {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      return { start: toIsoDate(s), end: toIsoDate(now) };
    }
    case "last_30": {
      const s = new Date(now);
      s.setDate(s.getDate() - 29);
      return { start: toIsoDate(s), end: toIsoDate(now) };
    }
    case "last_month": {
      const s = new Date(y, m - 1, 1);
      const e = new Date(y, m, 0);
      return { start: toIsoDate(s), end: toIsoDate(e) };
    }
    case "this_quarter": {
      const qStartMonth = Math.floor(m / 3) * 3;
      const s = new Date(y, qStartMonth, 1);
      const e = new Date(y, qStartMonth + 3, 0);
      return { start: toIsoDate(s), end: toIsoDate(e) };
    }
    case "this_year": {
      return { start: `${y}-01-01`, end: `${y}-12-31` };
    }
    case "this_month":
    default: {
      const s = new Date(y, m, 1);
      const e = new Date(y, m + 1, 0);
      return { start: toIsoDate(s), end: toIsoDate(e) };
    }
  }
}

type TrafficColor = "green" | "yellow" | "red" | "gray";

interface TrafficStatus {
  color: TrafficColor;
  label: string;
}

const TRAFFIC_STYLES: Record<TrafficColor, { dot: string; ring: string }> = {
  green: {
    dot: "bg-[#16A36A]",
    ring: "ring-4 ring-[#16A36A]/15",
  },
  yellow: {
    dot: "bg-[#D99418]",
    ring: "ring-4 ring-[#D99418]/15",
  },
  red: {
    dot: "bg-[#DC4F5D]",
    ring: "ring-4 ring-[#DC4F5D]/15",
  },
  gray: {
    dot: "bg-[#98A2B3]",
    ring: "ring-4 ring-[#98A2B3]/15",
  },
};

function FarolDot({ status }: { status: TrafficStatus }) {
  const st = TRAFFIC_STYLES[status.color];
  return (
    <span
      title={status.label}
      aria-label={status.label}
      className="inline-flex items-center gap-1.5"
    >
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${st.dot} ${st.ring}`} />
    </span>
  );
}

function DeltaCaption({
  deltaPct,
  fallback,
}: {
  deltaPct: string | null;
  fallback: string;
}) {
  if (deltaPct === null || deltaPct === undefined) {
    return <span className="text-[10px] text-[#98A2B3]">{fallback}</span>;
  }
  const num = Number(deltaPct);
  const sign = num >= 0 ? "+" : "";
  return (
    <span className="text-[10px] font-medium text-[#667085] dark:text-slate-400">
      {sign}
      {num.toFixed(1)}% vs anterior
    </span>
  );
}

export function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const { openQuickSale } = useQuickSale();
  const navigate = useNavigate();

  const [preset, setPreset] = useState<PeriodPreset>("this_month");
  const initialRange = useMemo(() => computePresetRange("this_month"), []);
  const [customStart, setCustomStart] = useState(initialRange.start);
  const [customEnd, setCustomEnd] = useState(initialRange.end);

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth() + 1);
  const [selectedDayIso, setSelectedDayIso] = useState(toIsoDate(now));
  const [drillMetric, setDrillMetric] = useState<{ key: string; title: string } | null>(null);

  const activeRange = useMemo(
    () => (preset === "custom" ? { start: customStart, end: customEnd } : computePresetRange(preset)),
    [preset, customStart, customEnd],
  );

  const canReports = hasPermission("reports:read");

  const { data: settings } = useQuery({
    queryKey: ["company-settings-header"],
    queryFn: () => apiRequest<CompanySettings>("/settings"),
    enabled: hasPermission("settings:read"),
  });

  const { data: dash, isLoading } = useQuery({
    queryKey: ["dashboard-overview", activeRange.start, activeRange.end],
    queryFn: () =>
      apiRequest<DashboardOverview>(
        `/reports/dashboard?start_date=${activeRange.start}&end_date=${activeRange.end}`,
      ),
    enabled: canReports,
  });

  const { data: calMarkers = [] } = useQuery({
    queryKey: ["calendar-month", calYear, calMonth],
    queryFn: () =>
      apiRequest<CalendarDayMarker[]>(
        `/reports/calendar-month?year=${calYear}&month=${calMonth}`,
      ),
    enabled: canReports,
  });

  const { data: daySummary, isFetching: dayLoading } = useQuery({
    queryKey: ["day-summary", selectedDayIso],
    queryFn: () =>
      apiRequest<DaySummary>(`/reports/day-summary?target_date=${selectedDayIso}`),
    enabled: canReports && Boolean(selectedDayIso),
  });

  const { data: recentOrders = [] } = useQuery({
    queryKey: ["recent-orders-dash"],
    queryFn: () => apiRequest<OrderRow[]>("/sales/orders"),
    enabled: hasPermission("orders:read"),
  });

  const { data: drillRows = [], isFetching: drillLoading } = useQuery({
    queryKey: ["drilldown", drillMetric?.key],
    queryFn: () => apiRequest<Record<string, unknown>[]>(`/reports/drilldown/${drillMetric!.key}`),
    enabled: Boolean(drillMetric),
  });

  if (!canReports) {
    return (
      <div className="rounded-xl border border-[#E6E8F0] bg-white p-5 text-center text-xs dark:border-[#242942] dark:bg-[#131626]">
        Use o menu lateral para acessar os módulos liberados ao seu perfil.
      </div>
    );
  }

  const firstName = (user?.full_name ?? "Gestor").split(" ")[0];
  const companyDisplay = settings?.trade_name || settings?.company_name || "Operação Vylire";
  const todayReadable = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);

  const shiftCalendarMonth = (delta: number) => {
    const d = new Date(calYear, calMonth - 1 + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth() + 1);
  };

  const firstWeekday = (new Date(calYear, calMonth - 1, 1).getDay() + 6) % 7;
  const daysInCalMonth = new Date(calYear, calMonth, 0).getDate();
  const markerMap = new Map(calMarkers.map((m) => [m.day, m]));
  const todayIso = toIsoDate(now);

  if (isLoading || !dash) {
    return (
      <div className="space-y-3">
        <div className="h-20 animate-pulse rounded-xl border border-[#E6E8F0] bg-white dark:border-[#242942] dark:bg-[#131626]" />
        <div className="grid gap-3 md:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-[#E6E8F0] bg-white dark:border-[#242942] dark:bg-[#131626]"
            />
          ))}
        </div>
      </div>
    );
  }

  const activePresetLabel = PRESET_OPTIONS.find((p) => p.id === preset)?.label ?? "Período";
  const totalOwnStock = Number(dash.own_stock_5kg) + Number(dash.own_stock_10kg);
  const revNum = Number(dash.revenue_period);
  const prevRevNum = Number(dash.prev_revenue);
  const receivedNum = Number(dash.total_received);
  const toReceiveNum = Number(dash.total_to_receive);
  const overdueNum = Number(dash.total_overdue_receivable);
  const opexNum = Number(dash.opex_period);
  const opexDelta = dash.opex_delta_pct !== null ? Number(dash.opex_delta_pct) : null;
  const totalCapexNum = Number(dash.total_capex);
  const capexRecPct = Number(dash.capex_recovered_pct);
  const netCashNum = Number(dash.operating_result_est);
  const producedNum = Number(dash.produced_units_period);
  const lossPctNum = Number(dash.losses_pct);
  const lossLimitNum = dash.losses_limit_pct !== null ? Number(dash.losses_limit_pct) : 2.0;
  const onTimePctNum = Number(dash.deliveries_on_time_pct);

  const farolFaturamento: TrafficStatus =
    prevRevNum > 0
      ? Number(dash.revenue_delta_pct) >= 0
        ? { color: "green", label: "Farol verde: faturamento acima ou igual ao período anterior" }
        : Number(dash.revenue_delta_pct) >= -10
          ? { color: "yellow", label: "Farol amarelo: leve recuo de até 10% frente ao período anterior" }
          : { color: "red", label: "Farol vermelho: queda superior a 10% frente ao período anterior" }
      : revNum > 0
        ? { color: "green", label: "Farol verde: vendas registradas no período" }
        : { color: "gray", label: "Farol cinza: sem vendas e sem base comparativa" };

  const farolQtdVendas: TrafficStatus =
    dash.prev_orders_count > 0
      ? dash.orders_count >= dash.prev_orders_count
        ? { color: "green", label: "Farol verde: volume de pedidos igual ou maior ao anterior" }
        : dash.orders_count >= dash.prev_orders_count * 0.85
          ? { color: "yellow", label: "Farol amarelo: leve redução na quantidade de pedidos" }
          : { color: "red", label: "Farol vermelho: queda relevante na quantidade de pedidos" }
      : dash.orders_count > 0
        ? { color: "green", label: "Farol verde: pedidos ativos no período" }
        : { color: "gray", label: "Farol cinza: sem base comparativa anterior" };

  const expectedReceivableTotal = receivedNum + toReceiveNum;
  const farolRecebido: TrafficStatus =
    expectedReceivableTotal > 0
      ? receivedNum / expectedReceivableTotal >= 0.7
        ? { color: "green", label: "Farol verde: boa conversão de recebimentos em caixa" }
        : receivedNum / expectedReceivableTotal >= 0.4
          ? { color: "yellow", label: "Farol amarelo: parte expressiva ainda a receber" }
          : { color: "red", label: "Farol vermelho: baixo percentual efetivamente recebido" }
      : { color: "gray", label: "Farol cinza: sem movimentação a receber" };

  const farolAReceber: TrafficStatus =
    toReceiveNum === 0 && overdueNum === 0
      ? { color: "green", label: "Farol verde: nenhum título vencido em aberto" }
      : overdueNum === 0
        ? { color: "green", label: "Farol verde: todos os títulos a receber estão em dia" }
        : overdueNum <= toReceiveNum * 0.25
          ? { color: "yellow", label: "Farol amarelo: atenção para títulos vencidos" }
          : { color: "red", label: "Farol vermelho: inadimplência elevada" };

  const farolOpex: TrafficStatus =
    opexDelta !== null
      ? opexDelta <= 5
        ? { color: "green", label: "Farol verde: despesas operacionais sob controle" }
        : opexDelta <= 20
          ? { color: "yellow", label: "Farol amarelo: aumento moderado de OPEX" }
          : { color: "red", label: "Farol vermelho: despesas cresceram acima de 20%" }
      : opexNum > 0
        ? { color: "gray", label: "Farol cinza: sem base anterior de OPEX para comparar" }
        : { color: "green", label: "Farol verde: sem despesas lançadas no período" };

  const farolCapex: TrafficStatus =
    dash.capex_count_period > 0
      ? { color: "green", label: "Farol verde: aportes CAPEX registrados no período" }
      : { color: "gray", label: "Farol cinza: nenhum novo investimento CAPEX neste período" };

  const farolInvestAcum: TrafficStatus =
    totalCapexNum === 0
      ? { color: "gray", label: "Farol cinza: nenhum investimento CAPEX cadastrado" }
      : capexRecPct >= 50
        ? { color: "green", label: "Farol verde: mais de 50% do investimento recuperado" }
        : capexRecPct > 0
          ? { color: "yellow", label: "Farol amarelo: investimento em recuperação gradual" }
          : { color: "red", label: "Farol vermelho: retorno líquido ainda não iniciou recuperação" };

  const farolResultado: TrafficStatus =
    receivedNum === 0 && Number(dash.total_paid) === 0
      ? { color: "gray", label: "Farol cinza: sem movimentação de caixa no período" }
      : netCashNum > 0
        ? { color: "green", label: "Farol verde: resultado de caixa positivo" }
        : netCashNum === 0
          ? { color: "yellow", label: "Farol amarelo: caixa empatado no período" }
          : { color: "red", label: "Farol vermelho: saídas superaram as entradas no período" };

  const farolProducao: TrafficStatus =
    dash.machines_count === 0
      ? { color: "gray", label: "Farol cinza: cadastre máquinas para acompanhar capacidade" }
      : producedNum > 0
        ? { color: "green", label: "Farol verde: produção ativa no período" }
        : { color: "yellow", label: "Farol amarelo: máquinas cadastradas sem produção no período" };

  const farolEstoque: TrafficStatus =
    totalOwnStock > 20
      ? { color: "green", label: "Farol verde: nível de estoque próprio adequado" }
      : totalOwnStock > 0
        ? { color: "yellow", label: "Farol amarelo: estoque próprio baixo, avaliar reposição" }
        : { color: "red", label: "Farol vermelho: estoque próprio zerado" };

  const farolPerdas: TrafficStatus =
    producedNum === 0 && Number(dash.lost_units_period) === 0
      ? { color: "gray", label: "Farol cinza: sem base produtiva no período" }
      : lossPctNum <= lossLimitNum
        ? { color: "green", label: `Farol verde: perdas dentro do limite (${lossLimitNum}%)` }
        : lossPctNum <= lossLimitNum * 1.5
          ? { color: "yellow", label: `Farol amarelo: perdas próximas ou pouco acima do limite (${lossLimitNum}%)` }
          : { color: "red", label: `Farol vermelho: perdas acima do limite (${lossLimitNum}%)` };

  const farolEntregas: TrafficStatus =
    dash.deliveries_done === 0 && dash.deliveries_pending === 0
      ? { color: "gray", label: "Farol cinza: nenhuma entrega programada no período" }
      : onTimePctNum >= 95
        ? { color: "green", label: "Farol verde: pontualidade excelente (>= 95%)" }
        : onTimePctNum >= 85
          ? { color: "yellow", label: "Farol amarelo: atenção para atrasos (85% a 94,9%)" }
          : { color: "red", label: "Farol vermelho: pontualidade abaixo de 85%" };

  return (
    <div className="space-y-4">
      {/* Cabeçalho Gerencial Vylire + Seletor de Período */}
      <div className="rounded-2xl border border-[#E6E8F0] bg-white p-4 shadow-2xs dark:border-[#242942] dark:bg-[#131626]">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#17182B] dark:text-white">
                Olá, {firstName}
              </h2>
              <span className="rounded-md bg-[#ECECFF] px-2 py-0.5 text-[10px] font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300">
                {companyDisplay}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] capitalize text-[#667085] dark:text-slate-400">
              {todayReadable} • Comparativo: {formatDateBR(dash.prev_period_start)} até{" "}
              {formatDateBR(dash.prev_period_end)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as PeriodPreset)}
              aria-label="Seletor de período"
              className="rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1.5 text-xs font-medium text-[#17182B] focus:border-[#5B5CE6] focus:outline-none dark:border-[#242942] dark:bg-[#0B0D17] dark:text-white"
            >
              {PRESET_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            {preset === "custom" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border px-2 py-1 text-xs"
                />
                <span className="text-xs text-[#667085]">até</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border px-2 py-1 text-xs"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                void downloadAuthenticatedFile(
                  "/reports/export/sales?fmt=xlsx",
                  "vylire-vendas.xlsx",
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#17182B] transition hover:border-[#5B5CE6] hover:text-[#5B5CE6] dark:border-[#242942] dark:bg-[#1B1F34] dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar
            </button>

            {hasPermission("orders:create") && (
              <button
                type="button"
                onClick={openQuickSale}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5B5CE6] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#494AD4]"
              >
                <Zap className="h-3.5 w-3.5" />
                Venda rápida
              </button>
            )}
          </div>
        </div>

        {/* Barra de Ações Rápidas */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 border-t border-[#E6E8F0] pt-3 dark:border-[#242942] sm:grid-cols-3 lg:grid-cols-5">
          {hasPermission("orders:create") && (
            <button
              type="button"
              onClick={openQuickSale}
              className="flex items-center gap-2.5 rounded-xl border border-[#5B5CE6]/30 bg-[#ECECFF]/60 p-2.5 text-left transition hover:border-[#5B5CE6] hover:bg-[#ECECFF] dark:border-[#5B5CE6]/40 dark:bg-[#5B5CE6]/15"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#5B5CE6] text-white">
                <Zap className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#17182B] dark:text-white">Nova venda</p>
                <p className="truncate text-[10px] text-[#667085] dark:text-slate-400">
                  Lançamento rápido
                </p>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate("/vendas")}
            className="flex items-center gap-2.5 rounded-xl border border-[#E6E8F0] bg-[#F7F8FC]/60 p-2.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#0B0D17]/60"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#5B5CE6] shadow-2xs dark:bg-[#131626] dark:text-indigo-300">
              <ShoppingCart className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#17182B] dark:text-white">Novo pedido</p>
              <p className="truncate text-[10px] text-[#667085] dark:text-slate-400">
                Kanban e filtros
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate("/operacao")}
            className="flex items-center gap-2.5 rounded-xl border border-[#E6E8F0] bg-[#F7F8FC]/60 p-2.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#0B0D17]/60"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#16A36A] shadow-2xs dark:bg-[#131626]">
              <Factory className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#17182B] dark:text-white">
                Registrar produção
              </p>
              <p className="truncate text-[10px] text-[#667085] dark:text-slate-400">
                Lotes e máquinas
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate("/financeiro")}
            className="flex items-center gap-2.5 rounded-xl border border-[#E6E8F0] bg-[#F7F8FC]/60 p-2.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#0B0D17]/60"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#DC4F5D] shadow-2xs dark:bg-[#131626]">
              <Wallet className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#17182B] dark:text-white">Lançar despesa</p>
              <p className="truncate text-[10px] text-[#667085] dark:text-slate-400">
                OPEX e contas a pagar
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate("/operacao")}
            className="flex items-center gap-2.5 rounded-xl border border-[#E6E8F0] bg-[#F7F8FC]/60 p-2.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#0B0D17]/60"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#D99418] shadow-2xs dark:bg-[#131626]">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#17182B] dark:text-white">
                Registrar compra
              </p>
              <p className="truncate text-[10px] text-[#667085] dark:text-slate-400">
                Revenda e insumos
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Hierarquia de Indicadores com Faróis Discretos (bolinhas) */}
      <div className="space-y-3">
        {/* Comercial */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#667085] dark:text-slate-400">
              Comercial • {activePresetLabel}
            </span>
            <span className="text-[10px] text-[#98A2B3]">
              Farol de desempenho por indicador • clique para detalhar
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setDrillMetric({ key: "sales", title: "Vendas do período" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>Faturamento</span>
                <FarolDot status={farolFaturamento} />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#17182B] dark:text-white">
                {formatBRL(dash.revenue_period)}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-[#667085] dark:text-slate-400">
                <span>{formatNumber(dash.bags_sold, 0)} sacos</span>
                <DeltaCaption deltaPct={dash.revenue_delta_pct} fallback="Sem base anterior" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDrillMetric({ key: "sales", title: "Pedidos registrados" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>Quantidade de vendas</span>
                <FarolDot status={farolQtdVendas} />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#17182B] dark:text-white">
                {dash.orders_count} pedido(s)
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                Anterior: {dash.prev_orders_count} • Ticket médio: {formatBRL(dash.avg_ticket)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDrillMetric({ key: "receivables", title: "Recebimentos" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>Valor recebido (caixa)</span>
                <FarolDot status={farolRecebido} />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#17182B] dark:text-white">
                {formatBRL(dash.total_received)}
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                Saldo disponível em contas: {formatBRL(dash.available_balance)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDrillMetric({ key: "receivables", title: "Valores a receber" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>Valores a receber</span>
                <FarolDot status={farolAReceber} />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#17182B] dark:text-white">
                {formatBRL(dash.total_to_receive)}
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                Vencido em atraso: {formatBRL(dash.total_overdue_receivable)}
              </p>
            </button>
          </div>
        </div>

        {/* Financeiro: CAPEX e OPEX separados */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#667085] dark:text-slate-400">
              Financeiro — OPEX & CAPEX (separados por natureza)
            </span>
            <Link
              to="/financeiro"
              className="text-[10px] font-medium text-[#5B5CE6] hover:underline dark:text-indigo-300"
            >
              Abrir módulo financeiro →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setDrillMetric({ key: "opex", title: "Lançamentos OPEX (Despesas)" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>OPEX do período</span>
                <FarolDot status={farolOpex} />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#17182B] dark:text-white">
                {formatBRL(dash.opex_period)}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-[#667085] dark:text-slate-400">
                <span>Pago: {formatBRL(dash.total_paid)}</span>
                <DeltaCaption deltaPct={dash.opex_delta_pct} fallback="Sem base" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDrillMetric({ key: "capex", title: "Investimentos CAPEX" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>CAPEX no período</span>
                <FarolDot status={farolCapex} />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#17182B] dark:text-white">
                {formatBRL(dash.capex_period)}
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                {dash.capex_count_period} aporte(s) • Anterior: {formatBRL(dash.prev_capex)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDrillMetric({ key: "capex", title: "CAPEX Acumulado e Payback" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span className="inline-flex items-center gap-1">
                  <Landmark className="h-3 w-3 text-[#667085]" />
                  Investimento acumulado
                </span>
                <FarolDot status={farolInvestAcum} />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#17182B] dark:text-white">
                {formatBRL(dash.total_capex)}
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                {formatNumber(dash.capex_recovered_pct, 1)}% recuperado ({dash.capex_count_total}{" "}
                registros)
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDrillMetric({ key: "payables", title: "Compromissos Financeiros" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>
                  Resultado caixa{" "}
                  <FieldHint text="Recebimentos efetivados menos pagamentos efetivados no período." />
                </span>
                <FarolDot status={farolResultado} />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#17182B] dark:text-white">
                {formatBRL(dash.operating_result_est)}
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                A pagar aberto: {formatBRL(dash.total_to_pay)}
              </p>
            </button>
          </div>
        </div>

        {/* Operacional */}
        <div>
          <div className="mb-1.5 px-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#667085] dark:text-slate-400">
              Operacional • Produção, Estoque, Perdas & Logística
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setDrillMetric({ key: "production", title: "Produção do período" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>Produção realizada</span>
                <FarolDot status={farolProducao} />
              </div>
              <p className="mt-1.5 text-lg font-bold text-[#17182B] dark:text-white">
                {formatNumber(dash.produced_units_period, 0)} un
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                {dash.machines_count} máquina(s) • Cap.{" "}
                {formatNumber(dash.installed_daily_capacity_kg, 0)} kg/dia
              </p>
            </button>

            <button
              type="button"
              onClick={() => navigate("/operacao")}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>Estoque disponível</span>
                <FarolDot status={farolEstoque} />
              </div>
              <p className="mt-1.5 text-lg font-bold text-[#17182B] dark:text-white">
                {formatNumber(totalOwnStock, 0)} sacos próprios
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                5kg: {formatNumber(dash.own_stock_5kg, 0)} | 10kg:{" "}
                {formatNumber(dash.own_stock_10kg, 0)} | Revenda:{" "}
                {formatNumber(dash.third_party_stock_total, 0)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDrillMetric({ key: "losses", title: "Perdas e ocorrências" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>Perdas registradas</span>
                <FarolDot status={farolPerdas} />
              </div>
              <p className="mt-1.5 text-lg font-bold text-[#17182B] dark:text-white">
                {formatNumber(dash.lost_units_period, 1)} un ({formatNumber(dash.losses_pct, 2)}%)
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                Custo estimado: {formatBRL(dash.losses_cost_period)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDrillMetric({ key: "deliveries", title: "Entregas do período" })}
              className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 text-left transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
            >
              <div className="flex items-center justify-between text-[11px] text-[#667085]">
                <span>Entregas realizadas</span>
                <FarolDot status={farolEntregas} />
              </div>
              <p className="mt-1.5 text-lg font-bold text-[#17182B] dark:text-white">
                {dash.deliveries_done} concluída(s)
              </p>
              <p className="mt-1 text-[10px] text-[#667085] dark:text-slate-400">
                {dash.deliveries_pending} pendente(s) • {formatNumber(dash.deliveries_on_time_pct, 1)}
                % no prazo
              </p>
            </button>
          </div>
        </div>
      </div>

      {/* Linha 1 de Gráficos + Calendário Interativo (sem espaços vazios) */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        {/* Evolução de Vendas x Meta (8 colunas) */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E8F0] bg-white p-4 dark:border-[#242942] dark:bg-[#131626] lg:col-span-8">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#17182B] dark:text-white">
                  Evolução de Vendas x Meta Diária Automática
                </h3>
                <p className="text-[10px] text-[#667085] dark:text-slate-400">
                  Passe o mouse ou clique em um dia para consultar os registros no calendário.
                </p>
              </div>
              {dash.auto_daily_goal_avg !== null && (
                <span className="rounded-full bg-[#ECECFF] px-2.5 py-0.5 text-[10px] font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300">
                  Média meta/dia: {formatBRL(dash.auto_daily_goal_avg)}
                </span>
              )}
            </div>
            <SalesGoalChart
              data={dash.daily_sales_series.map((p) => ({
                date_iso: p.date_iso,
                label: p.label,
                sales_total: Number(p.sales_total),
                cumulative_sales: Number(p.cumulative_sales),
                auto_daily_goal: p.auto_daily_goal !== null ? Number(p.auto_daily_goal) : null,
                cumulative_goal: p.cumulative_goal !== null ? Number(p.cumulative_goal) : null,
              }))}
              hasSufficientHistory={dash.has_sufficient_goal_history}
              goalSource={dash.auto_daily_goal_source}
              onSelectDate={(iso) => setSelectedDayIso(iso)}
            />
          </div>
        </div>

        {/* Calendário Interativo + Resumo do Dia (4 colunas) */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E8F0] bg-white p-4 dark:border-[#242942] dark:bg-[#131626] lg:col-span-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <CalendarIcon className="h-3.5 w-3.5 text-[#5B5CE6]" />
                <span className="text-xs font-semibold text-[#17182B] dark:text-white">
                  {MONTH_NAMES[calMonth - 1]} {calYear}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftCalendarMonth(-1)}
                  className="rounded-md border border-[#E6E8F0] p-1 text-[#667085] hover:border-[#5B5CE6] hover:text-[#5B5CE6] dark:border-[#242942]"
                  title="Mês anterior"
                >
                  <ChevronLeft className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftCalendarMonth(1)}
                  className="rounded-md border border-[#E6E8F0] p-1 text-[#667085] hover:border-[#5B5CE6] hover:text-[#5B5CE6] dark:border-[#242942]"
                  title="Próximo mês"
                >
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-[#667085]">
              {["S", "T", "Q", "Q", "S", "S", "D"].map((w, idx) => (
                <div key={idx} className="py-1">
                  {w}
                </div>
              ))}
              {Array.from({ length: firstWeekday }).map((_, i) => (
                <div key={`empty-${i}`} />
              ))}
              {Array.from({ length: daysInCalMonth }).map((_, idx) => {
                const day = idx + 1;
                const iso = `${calYear}-${String(calMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const marker = markerMap.get(day);
                const isSelected = iso === selectedDayIso;
                const isToday = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setSelectedDayIso(iso)}
                    className={`flex flex-col items-center rounded-lg py-1 text-[11px] transition ${
                      isSelected
                        ? "bg-[#5B5CE6] font-semibold text-white shadow-xs"
                        : isToday
                          ? "border border-[#5B5CE6] bg-[#ECECFF] font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-200"
                          : "text-[#17182B] hover:bg-[#F7F8FC] dark:text-slate-200 dark:hover:bg-slate-800/70"
                    }`}
                  >
                    <span>{day}</span>
                    <span className="mt-0.5 flex h-1.5 items-center gap-0.5">
                      {marker && marker.sales_count > 0 && (
                        <span
                          className={`h-1 w-1 rounded-full ${
                            isSelected ? "bg-white" : "bg-[#5B5CE6]"
                          }`}
                        />
                      )}
                      {marker && marker.deliveries_count > 0 && (
                        <span className="h-1 w-1 rounded-full bg-[#16A36A]" />
                      )}
                      {marker && (marker.expenses_count > 0 || marker.tasks_count > 0) && (
                        <span className="h-1 w-1 rounded-full bg-[#D99418]" />
                      )}
                      {marker && marker.occurrences_count > 0 && (
                        <span className="h-1 w-1 rounded-full bg-[#DC4F5D]" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2 border-t border-[#E6E8F0] pt-2 text-[9.5px] text-[#667085] dark:border-[#242942]">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#5B5CE6]" /> Vendas
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#16A36A]" /> Entregas
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D99418]" /> Contas/Tarefas
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#DC4F5D]" /> Ocorrências
              </span>
            </div>

            {/* Detalhe da Data Selecionada */}
            <div className="mt-3 rounded-xl border border-[#E6E8F0] bg-[#F7F8FC] p-3 dark:border-[#242942] dark:bg-[#0B0D17]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#17182B] dark:text-white">
                  Resumo de {formatDateBR(selectedDayIso)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCustomStart(selectedDayIso);
                    setCustomEnd(selectedDayIso);
                    setPreset("custom");
                  }}
                  className="text-[10px] font-semibold text-[#5B5CE6] hover:underline dark:text-indigo-300"
                >
                  Filtrar painel neste dia
                </button>
              </div>

              {dayLoading || !daySummary ? (
                <p className="mt-2 text-[11px] text-[#667085]">Carregando movimentações...</p>
              ) : (
                <div className="mt-2 space-y-2 text-[11px]">
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="rounded-lg bg-white p-2 dark:bg-[#131626]">
                      <span className="text-[9.5px] text-[#667085]">Vendido ({daySummary.sales_count})</span>
                      <p className="font-semibold text-[#5B5CE6]">
                        {formatBRL(daySummary.sales_total)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white p-2 dark:bg-[#131626]">
                      <span className="text-[9.5px] text-[#667085]">Recebimentos</span>
                      <p className="font-semibold text-[#16A36A]">
                        {formatBRL(daySummary.receipts_total)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white p-2 dark:bg-[#131626]">
                      <span className="text-[9.5px] text-[#667085]">Despesas pagas</span>
                      <p className="font-semibold text-[#DC4F5D]">
                        {formatBRL(daySummary.expenses_total)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white p-2 dark:bg-[#131626]">
                      <span className="text-[9.5px] text-[#667085]">Produção / Entregas</span>
                      <p className="font-semibold text-[#17182B] dark:text-white">
                        {formatNumber(daySummary.production_qty, 0)} un • {daySummary.deliveries_done}/
                        {daySummary.deliveries_total}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-[#667085]">
                    <span>Pendentes: {daySummary.pending_orders_count}</span>
                    <span>Ocorrências: {daySummary.occurrences_count}</span>
                  </div>

                  {daySummary.highlights.length > 0 ? (
                    <ul className="space-y-1 border-t border-[#E6E8F0] pt-1.5 text-[10px] text-[#667085] dark:border-[#242942] dark:text-slate-300">
                      {daySummary.highlights.slice(0, 5).map((h, i) => (
                        <li key={i} className="truncate">
                          • {h}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[10px] text-[#98A2B3]">
                      Sem registros operacionais nesta data.
                    </p>
                  )}
                </div>
              )}
            </div>
        </div>
      </div>

      {/* Linha 2 de Gráficos: 3 colunas equilibradas (Despesas | Perdas | Fluxo de Caixa) */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E8F0] bg-white p-4 dark:border-[#242942] dark:bg-[#131626]">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#17182B] dark:text-white">
                Despesas: Realizadas x Estimadas
              </h3>
              <button
                type="button"
                onClick={() => setDrillMetric({ key: "opex", title: "Despesas OPEX" })}
                className="text-[10px] font-medium text-[#5B5CE6] hover:underline"
              >
                Detalhes
              </button>
            </div>
            <ExpensesComparisonChart
              data={dash.expenses_series.map((e) => ({
                label: e.label,
                realized_paid: Number(e.realized_paid),
                committed: Number(e.committed),
                estimated: Number(e.estimated),
              }))}
              estimateNote={dash.opex_estimate_note}
              onBarClick={() => setDrillMetric({ key: "opex", title: "Despesas OPEX" })}
            />
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E8F0] bg-white p-4 dark:border-[#242942] dark:bg-[#131626]">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#17182B] dark:text-white">
                Perdas Operacionais & Origens
              </h3>
              <button
                type="button"
                onClick={() => setDrillMetric({ key: "losses", title: "Perdas e ocorrências" })}
                className="text-[10px] font-medium text-[#5B5CE6] hover:underline"
              >
                Detalhes
              </button>
            </div>
            <LossesTrendChart
              series={dash.losses_series.map((l) => ({
                label: l.label,
                lost_qty: Number(l.lost_qty),
                lost_cost: Number(l.lost_cost),
              }))}
              bySector={dash.losses_by_sector.map((s) => ({
                label: s.label,
                value: Number(s.value),
              }))}
              lossPct={Number(dash.losses_pct)}
              limitPct={dash.losses_limit_pct !== null ? Number(dash.losses_limit_pct) : null}
              onClickDetail={() =>
                setDrillMetric({ key: "losses", title: "Perdas e ocorrências" })
              }
            />
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E8F0] bg-white p-4 dark:border-[#242942] dark:bg-[#131626]">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#17182B] dark:text-white">
                Fluxo de Caixa Realizado
              </h3>
              <Link
                to="/financeiro"
                className="text-[10px] font-medium text-[#5B5CE6] hover:underline"
              >
                Ver contas →
              </Link>
            </div>
            <ProcfyDivergingChart
              data={dash.weekly_series.map((d) => ({
                label: d.label,
                inflow: Number(d.inflows),
                outflow: Number(d.outflows),
              }))}
            />
          </div>
        </div>
      </div>

      {/* Últimos Pedidos com Status Separados (Operacional x Pagamento) */}
      <div className="rounded-2xl border border-[#E6E8F0] bg-white p-4 dark:border-[#242942] dark:bg-[#131626]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[#5B5CE6]" />
            <h3 className="text-xs font-semibold text-[#17182B] dark:text-white">
              Últimos pedidos e situação financeira
            </h3>
          </div>
          <Link
            to="/vendas"
            className="text-xs font-medium text-[#5B5CE6] hover:underline dark:text-indigo-300"
          >
            Ver Kanban e filtros avançados →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="border-b border-[#E6E8F0] text-[10px] uppercase text-[#667085] dark:border-[#242942]">
              <tr>
                <th className="py-2 pr-2">Pedido</th>
                <th className="px-2 py-2">Data</th>
                <th className="px-2 py-2">Cliente</th>
                <th className="px-2 py-2">Valor</th>
                <th className="px-2 py-2">Pagamento</th>
                <th className="py-2 pl-2 text-right">Status operacional</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E8F0] dark:divide-[#242942]">
              {recentOrders.slice(0, 6).map((ord) => (
                <tr key={ord.id} className="hover:bg-[#F7F8FC] dark:hover:bg-slate-800/30">
                  <td className="py-2 pr-2 font-semibold text-[#17182B] dark:text-white">
                    #{ord.order_number}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-[#667085]">
                    {formatDateBR(ord.created_at)}
                  </td>
                  <td className="px-2 py-2 font-medium text-[#17182B] dark:text-slate-200">
                    {ord.customer_name ?? "Cliente"}
                  </td>
                  <td className="px-2 py-2 font-semibold text-[#17182B] dark:text-white">
                    {formatBRL(ord.total_amount)}
                  </td>
                  <td className="px-2 py-2">
                    <PaymentStatusBadge status={ord.payment_status} />
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <OperationalStatusBadge status={ord.status} />
                  </td>
                </tr>
              ))}
              {recentOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-[#667085]">
                    Nenhum pedido registrado ainda. Use &ldquo;Venda rápida&rdquo; para começar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Drill-Down */}
      {drillMetric && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17182B]/45 p-3 backdrop-blur-xs">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-[#E6E8F0] bg-white shadow-2xl dark:border-[#242942] dark:bg-[#131626]">
            <div className="flex items-center justify-between border-b border-[#E6E8F0] px-4 py-3 dark:border-[#242942]">
              <div>
                <h3 className="text-xs font-semibold text-[#17182B] dark:text-white">
                  Detalhamento: {drillMetric.title}
                </h3>
                <p className="text-[10px] text-[#667085]">
                  Registros de origem auditáveis do sistema Vylire
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void downloadAuthenticatedFile(
                      `/reports/export/${drillMetric.key}?fmt=xlsx`,
                      `vylire-${drillMetric.key}.xlsx`,
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E6E8F0] px-2.5 py-1 text-[11px] font-medium text-[#17182B] hover:border-[#5B5CE6] dark:border-[#242942] dark:text-slate-200"
                >
                  <Download className="h-3 w-3" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() => setDrillMetric(null)}
                  className="rounded-lg p-1 text-[#667085] hover:bg-[#F7F8FC] dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-[70vh] overflow-auto p-4">
              {drillLoading ? (
                <p className="text-xs text-[#667085]">Carregando registros...</p>
              ) : drillRows.length === 0 ? (
                <p className="text-xs text-[#667085]">Nenhum registro encontrado.</p>
              ) : (
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-[#E6E8F0] text-[10px] uppercase text-[#667085] dark:border-[#242942]">
                    <tr>
                      {Object.keys(drillRows[0]).map((col) => (
                        <th key={col} className="px-2 py-2">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E8F0] dark:divide-[#242942]">
                    {drillRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[#F7F8FC] dark:hover:bg-slate-800/40">
                        {Object.values(row).map((val, cIdx) => (
                          <td key={cIdx} className="px-2 py-2 text-[#17182B] dark:text-slate-200">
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
