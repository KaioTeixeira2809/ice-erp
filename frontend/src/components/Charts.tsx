import { useState } from "react";
import { formatBRL, formatNumber } from "../lib/format";

export interface DivergingPoint {
  label: string;
  inflow: number;
  outflow: number;
}

export function ProcfyDivergingChart({ data }: { data: DivergingPoint[] }) {
  const width = 420;
  const height = 128;
  const padLeft = 56;
  const padRight = 10;
  const padTop = 10;
  const padBottom = 20;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const midY = padTop + chartH / 2;
  const halfH = chartH / 2;

  const maxAbs = Math.max(50, ...data.flatMap((d) => [d.inflow, d.outflow]));
  const stepX = data.length > 0 ? chartW / data.length : chartW;
  const barW = Math.min(30, Math.max(12, stepX * 0.56));

  const netLine = data
    .map((d, i) => {
      const cx = padLeft + stepX * i + stepX / 2;
      const net = d.inflow - d.outflow;
      const clamped = Math.max(-maxAbs, Math.min(maxAbs, net));
      const cy = midY - (clamped / maxAbs) * halfH;
      return `${cx},${cy}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none overflow-visible"
      role="img"
      aria-label="Entradas e saídas diárias"
    >
      {[1, 0, -1].map((sign) => {
        const y = midY - sign * halfH;
        return (
          <g key={sign}>
            <line
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              className={
                sign === 0
                  ? "stroke-slate-300 dark:stroke-slate-700"
                  : "stroke-slate-200/70 dark:stroke-slate-800"
              }
              strokeDasharray={sign === 0 ? undefined : "2 2"}
            />
            <text
              x={padLeft - 6}
              y={y + 3}
              textAnchor="end"
              className="fill-[#667085] text-[8.5px] dark:fill-slate-400"
            >
              {sign === 0 ? "R$ 0" : formatBRL(sign * maxAbs).replace(",00", "")}
            </text>
          </g>
        );
      })}

      {data.map((d, i) => {
        const cx = padLeft + stepX * i + stepX / 2;
        const hIn = Math.max(1.5, (d.inflow / maxAbs) * halfH);
        const hOut = Math.max(1.5, (d.outflow / maxAbs) * halfH);
        return (
          <g key={d.label}>
            <rect
              x={cx - barW / 2}
              y={midY - hIn}
              width={barW}
              height={hIn}
              rx={2}
              fill="#16A36A"
              className="opacity-85 hover:opacity-100"
            >
              <title>{`${d.label} — Entradas: ${formatBRL(d.inflow)}`}</title>
            </rect>
            <rect
              x={cx - barW / 2}
              y={midY}
              width={barW}
              height={hOut}
              rx={2}
              fill="#DC4F5D"
              className="opacity-85 hover:opacity-100"
            >
              <title>{`${d.label} — Saídas: ${formatBRL(d.outflow)}`}</title>
            </rect>
            <text
              x={cx}
              y={height - 4}
              textAnchor="middle"
              className="fill-[#667085] text-[8.5px] dark:fill-slate-400"
            >
              {d.label}
            </text>
          </g>
        );
      })}

      {data.length > 1 && (
        <polyline
          fill="none"
          className="stroke-[#17182B] dark:stroke-slate-200"
          strokeWidth="1.4"
          points={netLine}
        />
      )}
      {data.map((d, i) => {
        const cx = padLeft + stepX * i + stepX / 2;
        const net = Math.max(-maxAbs, Math.min(maxAbs, d.inflow - d.outflow));
        const cy = midY - (net / maxAbs) * halfH;
        return (
          <circle
            key={`net-${d.label}`}
            cx={cx}
            cy={cy}
            r={2.5}
            className="fill-[#17182B] dark:fill-white"
          >
            <title>{`${d.label} — Líquido: ${formatBRL(d.inflow - d.outflow)}`}</title>
          </circle>
        );
      })}
    </svg>
  );
}

export interface SalesDailyPoint {
  date_iso: string;
  label: string;
  sales_total: number;
  cumulative_sales: number;
  auto_daily_goal: number | null;
  cumulative_goal: number | null;
}

export function SalesGoalChart({
  data,
  hasSufficientHistory,
  goalSource,
  onSelectDate,
}: {
  data: SalesDailyPoint[];
  hasSufficientHistory: boolean;
  goalSource: string;
  onSelectDate?: (dateIso: string) => void;
}) {
  const [mode, setMode] = useState<"daily" | "cumulative">("daily");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center text-xs text-[#667085] dark:text-slate-400">
        Sem registros de vendas para o período selecionado.
      </div>
    );
  }

  const width = 520;
  const height = 165;
  const padLeft = 56;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 24;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const vals = data.flatMap((d) =>
    mode === "daily"
      ? [d.sales_total, d.auto_daily_goal ?? 0]
      : [d.cumulative_sales, d.cumulative_goal ?? 0],
  );
  const maxVal = Math.max(100, ...vals) * 1.1;
  const stepX = chartW / Math.max(1, data.length);
  const barW = Math.min(24, Math.max(4, stepX * 0.55));
  const labelStride = Math.max(1, Math.ceil(data.length / 8));

  const yFor = (v: number) => padTop + chartH - (v / maxVal) * chartH;

  const goalPoints = data
    .map((d, i) => {
      const target = mode === "daily" ? d.auto_daily_goal : d.cumulative_goal;
      if (target === null) return null;
      const cx = padLeft + stepX * i + stepX / 2;
      return `${cx},${yFor(target)}`;
    })
    .filter(Boolean)
    .join(" ");

  const cumLine = data
    .map((d, i) => {
      const cx = padLeft + stepX * i + stepX / 2;
      return `${cx},${yFor(d.cumulative_sales)}`;
    })
    .join(" ");

  const active = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-[#667085] dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#5B5CE6]" />
            Realizado
          </span>
          {hasSufficientHistory && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 border-t-2 border-dashed border-[#D99418]" />
              Meta ({goalSource})
            </span>
          )}
        </div>

        <div className="inline-flex rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] p-0.5 dark:border-[#242942] dark:bg-[#0B0D17]">
          <button
            type="button"
            onClick={() => setMode("daily")}
            className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
              mode === "daily"
                ? "bg-white text-[#5B5CE6] shadow-2xs dark:bg-[#131626] dark:text-indigo-300"
                : "text-[#667085]"
            }`}
          >
            Diário
          </button>
          <button
            type="button"
            onClick={() => setMode("cumulative")}
            className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
              mode === "cumulative"
                ? "bg-white text-[#5B5CE6] shadow-2xs dark:bg-[#131626] dark:text-indigo-300"
                : "text-[#667085]"
            }`}
          >
            Acumulado
          </button>
        </div>
      </div>

      {!hasSufficientHistory && (
        <p className="rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1 text-[10px] text-[#667085] dark:border-[#242942] dark:bg-[#0B0D17] dark:text-slate-400">
          {goalSource}
        </p>
      )}

      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none">
          {[0, 0.5, 1].map((t) => {
            const y = padTop + chartH - t * chartH;
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className="stroke-[#E6E8F0] dark:stroke-[#242942]"
                  strokeDasharray={t === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#667085] text-[8.5px] dark:fill-slate-400"
                >
                  {formatBRL(t * maxVal).replace(",00", "")}
                </text>
              </g>
            );
          })}

          {mode === "daily" ? (
            data.map((d, i) => {
              const cx = padLeft + stepX * i + stepX / 2;
              const h = Math.max(2, (d.sales_total / maxVal) * chartH);
              const metGoal =
                d.auto_daily_goal !== null && d.auto_daily_goal > 0 && d.sales_total >= d.auto_daily_goal;
              return (
                <g key={d.date_iso}>
                  <rect
                    x={cx - barW / 2}
                    y={yFor(d.sales_total)}
                    width={barW}
                    height={h}
                    rx={2}
                    fill={metGoal ? "#16A36A" : "#5B5CE6"}
                    className="cursor-pointer opacity-85 transition hover:opacity-100"
                    onMouseEnter={() => setHoverIdx(i)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => onSelectDate?.(d.date_iso)}
                  />
                </g>
              );
            })
          ) : (
            <polyline
              fill="none"
              stroke="#5B5CE6"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={cumLine}
            />
          )}

          {hasSufficientHistory && goalPoints && (
            <polyline
              fill="none"
              stroke="#D99418"
              strokeWidth="1.6"
              strokeDasharray="4 3"
              points={goalPoints}
            />
          )}

          {data.map((d, i) => {
            const cx = padLeft + stepX * i + stepX / 2;
            const showLabel = i % labelStride === 0 || i === data.length - 1;
            return (
              <g key={`x-${d.date_iso}`}>
                {mode === "cumulative" && (
                  <circle
                    cx={cx}
                    cy={yFor(d.cumulative_sales)}
                    r={hoverIdx === i ? 4.5 : 2.5}
                    fill="#5B5CE6"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverIdx(i)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => onSelectDate?.(d.date_iso)}
                  />
                )}
                {showLabel && (
                  <text
                    x={cx}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-[#667085] text-[8.5px] dark:fill-slate-400"
                  >
                    {d.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {active && (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1.5 text-[11px] dark:border-[#242942] dark:bg-[#0B0D17]">
            <span className="font-semibold text-[#17182B] dark:text-white">{active.label}</span>
            <span>
              Vendas: <strong className="text-[#5B5CE6]">{formatBRL(active.sales_total)}</strong>
            </span>
            {active.auto_daily_goal !== null && (
              <span>
                Meta dia: <strong>{formatBRL(active.auto_daily_goal)}</strong> (
                <span
                  className={
                    active.sales_total - active.auto_daily_goal >= 0
                      ? "text-[#16A36A]"
                      : "text-[#DC4F5D]"
                  }
                >
                  {active.sales_total - active.auto_daily_goal >= 0 ? "+" : ""}
                  {formatBRL(active.sales_total - active.auto_daily_goal)}
                </span>
                )
              </span>
            )}
            <span>
              Acumulado: <strong>{formatBRL(active.cumulative_sales)}</strong>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export interface ExpenseSeriesPoint {
  label: string;
  realized_paid: number;
  committed: number;
  estimated: number;
}

export function ExpensesComparisonChart({
  data,
  estimateNote,
  onBarClick,
}: {
  data: ExpenseSeriesPoint[];
  estimateNote: string;
  onBarClick?: () => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-xs text-[#667085] dark:text-slate-400">
        Sem lançamentos de despesas para comparação.
      </div>
    );
  }

  const width = 460;
  const height = 152;
  const padLeft = 54;
  const padRight = 10;
  const padTop = 12;
  const padBottom = 22;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(
    100,
    ...data.flatMap((d) => [d.realized_paid, d.committed, d.estimated]),
  ) * 1.1;
  const stepX = chartW / Math.max(1, data.length);
  const subBarW = Math.min(14, Math.max(4, (stepX * 0.68) / 3));

  const active = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#667085] dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-[#DC4F5D]" /> Pago (realizado)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-[#D99418]" /> Lançado (compromissos)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-[#98A2B3]" /> Estimado (projeção)
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none">
        {[0, 0.5, 1].map((t) => {
          const y = padTop + chartH - t * chartH;
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className="stroke-[#E6E8F0] dark:stroke-[#242942]"
                strokeDasharray={t === 0 ? undefined : "3 3"}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-[#667085] text-[8.5px] dark:fill-slate-400"
              >
                {formatBRL(t * maxVal).replace(",00", "")}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const gx = padLeft + stepX * i + stepX / 2;
          const hPaid = Math.max(2, (d.realized_paid / maxVal) * chartH);
          const hComm = Math.max(2, (d.committed / maxVal) * chartH);
          const hEst = Math.max(2, (d.estimated / maxVal) * chartH);
          return (
            <g
              key={d.label}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              onClick={() => onBarClick?.()}
            >
              <rect
                x={gx - subBarW * 1.5 - 1}
                y={padTop + chartH - hPaid}
                width={subBarW}
                height={hPaid}
                rx={2}
                fill="#DC4F5D"
              />
              <rect
                x={gx - subBarW * 0.5}
                y={padTop + chartH - hComm}
                width={subBarW}
                height={hComm}
                rx={2}
                fill="#D99418"
              />
              <rect
                x={gx + subBarW * 0.5 + 1}
                y={padTop + chartH - hEst}
                width={subBarW}
                height={hEst}
                rx={2}
                fill="#98A2B3"
                opacity={0.75}
              />
              <text
                x={gx}
                y={height - 5}
                textAnchor="middle"
                className="fill-[#667085] text-[8.5px] dark:fill-slate-400"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1 text-[11px] dark:border-[#242942] dark:bg-[#0B0D17]">
          <strong>{active.label}</strong>
          <span>Pago: {formatBRL(active.realized_paid)}</span>
          <span>Lançado: {formatBRL(active.committed)}</span>
          <span>Estimado: {formatBRL(active.estimated)}</span>
        </div>
      )}

      {estimateNote && (
        <p className="rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1.5 text-[10px] text-[#667085] dark:border-[#242942] dark:bg-[#0B0D17] dark:text-slate-400">
          {estimateNote}
        </p>
      )}
    </div>
  );
}

export interface LossSeriesPoint {
  label: string;
  lost_qty: number;
  lost_cost: number;
}

export function LossesTrendChart({
  series,
  bySector,
  lossPct,
  limitPct,
  onClickDetail,
}: {
  series: LossSeriesPoint[];
  bySector: { label: string; value: number }[];
  lossPct: number;
  limitPct: number | null;
  onClickDetail?: () => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const maxQty = Math.max(1, ...series.map((s) => s.lost_qty));
  const width = 420;
  const height = 132;
  const padLeft = 36;
  const padRight = 10;
  const padTop = 10;
  const padBottom = 20;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const stepX = chartW / Math.max(1, series.length);
  const barW = Math.min(22, Math.max(6, stepX * 0.55));
  const active = hoverIdx !== null ? series[hoverIdx] : null;
  const sectorTotal = bySector.reduce((acc, s) => acc + s.value, 0);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-[#667085] dark:text-slate-400">
          Taxa atual de perda:{" "}
          <strong
            className={
              limitPct !== null && lossPct > limitPct ? "text-[#DC4F5D]" : "text-[#17182B] dark:text-white"
            }
          >
            {formatNumber(lossPct, 2)}%
          </strong>
        </span>
        {limitPct !== null ? (
          <span className="rounded-full bg-[#ECECFF] px-2 py-0.5 text-[10px] font-medium text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300">
            Meta/Limite: até {formatNumber(limitPct, 1)}%
          </span>
        ) : (
          <span className="text-[10px] text-[#98A2B3]">Sem meta de perda cadastrada</span>
        )}
      </div>

      {series.length === 0 ? (
        <div className="flex h-28 items-center justify-center text-xs text-[#667085] dark:text-slate-400">
          Nenhuma perda registrada no período.
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none">
          {[0, 0.5, 1].map((t) => {
            const y = padTop + chartH - t * chartH;
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className="stroke-[#E6E8F0] dark:stroke-[#242942]"
                  strokeDasharray={t === 0 ? undefined : "2 2"}
                />
                <text
                  x={padLeft - 5}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#667085] text-[8.5px] dark:fill-slate-400"
                >
                  {Math.round(t * maxQty)}
                </text>
              </g>
            );
          })}
          {series.map((s, i) => {
            const cx = padLeft + stepX * i + stepX / 2;
            const h = Math.max(2, (s.lost_qty / maxQty) * chartH);
            return (
              <g
                key={s.label}
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => onClickDetail?.()}
              >
                <rect
                  x={cx - barW / 2}
                  y={padTop + chartH - h}
                  width={barW}
                  height={h}
                  rx={2}
                  fill="#D99418"
                  className="opacity-85 hover:opacity-100"
                />
                <text
                  x={cx}
                  y={height - 4}
                  textAnchor="middle"
                  className="fill-[#667085] text-[8.5px] dark:fill-slate-400"
                >
                  {s.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}

      {active && (
        <div className="flex items-center justify-between rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1 text-[11px] dark:border-[#242942] dark:bg-[#0B0D17]">
          <span>{active.label}</span>
          <span>Qtd perdida: {formatNumber(active.lost_qty, 1)} un</span>
          <span>Custo estimado: {formatBRL(active.lost_cost)}</span>
        </div>
      )}

      {bySector.length > 0 && (
        <div className="space-y-1 pt-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#667085]">
            Origem das perdas por setor
          </p>
          <div className="flex flex-wrap gap-1.5">
            {bySector.map((sec) => {
              const pct = sectorTotal > 0 ? Math.round((sec.value / sectorTotal) * 100) : 0;
              return (
                <button
                  key={sec.label}
                  type="button"
                  onClick={() => onClickDetail?.()}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E6E8F0] bg-[#F7F8FC] px-2 py-0.5 text-[10px] text-[#17182B] transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#0B0D17] dark:text-slate-200"
                >
                  <span className="capitalize">{sec.label}</span>
                  <strong className="text-[#D99418]">
                    {formatNumber(sec.value, 1)} ({pct}%)
                  </strong>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function CircularGoalRing({
  percent,
  label = "atingido",
}: {
  percent: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 38;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;

  return (
    <div className="relative h-24 w-24 shrink-0">
      <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90">
        <circle
          cx="48"
          cy="48"
          r={r}
          fill="transparent"
          className="stroke-[#E6E8F0] dark:stroke-[#242942]"
          strokeWidth="8"
        />
        <circle
          cx="48"
          cy="48"
          r={r}
          fill="transparent"
          stroke="#5B5CE6"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-sm font-semibold text-[#17182B] dark:text-white">
          {percent.toFixed(0)}%
        </span>
        <span className="text-[9px] text-[#667085]">{label}</span>
      </div>
    </div>
  );
}

const SLICE_COLORS = ["#5B5CE6", "#16A36A", "#D99418", "#98A2B3", "#DC4F5D"];

export function DonutBreakdownChart({
  slices,
  emptyLabel = "Sem dados",
}: {
  slices: { label: string; value: number }[];
  emptyLabel?: string;
}) {
  const valid = slices.filter((s) => s.value > 0);
  const total = valid.reduce((acc, s) => acc + s.value, 0);

  if (total <= 0) {
    return (
      <div className="flex h-28 items-center justify-center text-[11px] text-[#667085]">
        {emptyLabel}
      </div>
    );
  }

  let cumulative = 0;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-around">
      <div className="relative h-24 w-24 shrink-0">
        <svg viewBox="0 0 124 124" className="h-full w-full -rotate-90">
          {valid.map((s, idx) => {
            const pct = s.value / total;
            const dash = pct * circumference;
            const offset = -cumulative * circumference;
            cumulative += pct;
            return (
              <circle
                key={s.label}
                cx="62"
                cy="62"
                r={radius}
                fill="transparent"
                stroke={SLICE_COLORS[idx % SLICE_COLORS.length]}
                strokeWidth="18"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
              />
            );
          })}
        </svg>
      </div>

      <div className="w-full space-y-1 sm:max-w-44">
        {valid.slice(0, 5).map((s, idx) => (
          <div key={s.label} className="flex items-center justify-between gap-2 text-[11px]">
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
              />
              <span className="truncate text-[#17182B] dark:text-slate-300">{s.label}</span>
            </span>
            <span className="shrink-0 font-medium text-[#667085]">
              {Math.round((s.value / total) * 100)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
