import { useId, useState } from "react";
import { formatBRL, formatNumber } from "../lib/format";

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace(".", ",")}M`;
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}${k >= 10 ? k.toFixed(0) : k.toFixed(1).replace(".", ",")}k`;
  }
  if (abs === 0) return "0";
  return `${sign}${Math.round(abs)}`;
}

export interface DivergingPoint {
  label: string;
  inflow: number;
  outflow: number;
}

/**
 * Fluxo de caixa realizado estilo Vylire:
 * barras suaves acima/abaixo de zero, rótulos numéricos compactos, linha líquida e tooltip interativo.
 */
export function ProcfyDivergingChart({ data }: { data: DivergingPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");

  if (data.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-xs text-[#667085] dark:text-slate-400">
        Sem movimentações financeiras registradas no período.
      </div>
    );
  }

  const width = 420;
  const height = 158;
  const padLeft = 46;
  const padRight = 10;
  const padTop = 18;
  const padBottom = 26;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const midY = padTop + chartH / 2;
  const halfH = chartH / 2;

  const maxAbs = Math.max(50, ...data.flatMap((d) => [d.inflow, d.outflow])) * 1.15;
  const stepX = chartW / Math.max(1, data.length);
  const barW = Math.min(16, Math.max(7, stepX * 0.42));

  const netLine = data
    .map((d, i) => {
      const cx = padLeft + stepX * i + stepX / 2;
      const net = d.inflow - d.outflow;
      const clamped = Math.max(-maxAbs, Math.min(maxAbs, net));
      const cy = midY - (clamped / maxAbs) * halfH;
      return `${cx},${cy}`;
    })
    .join(" ");

  const active = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#667085] dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#16A36A]" /> Entradas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#DC4F5D]" /> Saídas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-[#5B5CE6]" /> Saldo líquido
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none overflow-visible"
        role="img"
        aria-label="Entradas e saídas diárias"
      >
        <defs>
          <linearGradient id={`${uid}-in`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#16A36A" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#16A36A" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={`${uid}-out`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#DC4F5D" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#DC4F5D" stopOpacity="0.88" />
          </linearGradient>
        </defs>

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
                    ? "stroke-[#CBD5E1] dark:stroke-slate-700"
                    : "stroke-[#E6E8F0] dark:stroke-[#242942]"
                }
                strokeWidth={sign === 0 ? 1 : 0.8}
                strokeDasharray={sign === 0 ? undefined : "3 3"}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-[#98A2B3] text-[8px] dark:fill-slate-500"
              >
                {sign === 0 ? "0" : formatCompactMoney(sign * maxAbs)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padLeft + stepX * i + stepX / 2;
          const hIn = d.inflow > 0 ? Math.max(3, (d.inflow / maxAbs) * halfH) : 0;
          const hOut = d.outflow > 0 ? Math.max(3, (d.outflow / maxAbs) * halfH) : 0;
          const isHovered = hoverIdx === i;
          return (
            <g
              key={d.label}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              {isHovered && (
                <rect
                  x={cx - stepX * 0.42}
                  y={padTop - 4}
                  width={stepX * 0.84}
                  height={chartH + 8}
                  rx={6}
                  className="fill-[#ECECFF]/60 dark:fill-[#5B5CE6]/10"
                />
              )}
              {hIn > 0 && (
                <>
                  <rect
                    x={cx - barW / 2}
                    y={midY - hIn}
                    width={barW}
                    height={hIn}
                    rx={3.5}
                    fill={`url(#${uid}-in)`}
                  />
                  <text
                    x={cx}
                    y={midY - hIn - 4}
                    textAnchor="middle"
                    className="fill-[#16A36A] text-[7.5px] font-semibold"
                  >
                    {formatCompactMoney(d.inflow)}
                  </text>
                </>
              )}
              {hOut > 0 && (
                <>
                  <rect
                    x={cx - barW / 2}
                    y={midY}
                    width={barW}
                    height={hOut}
                    rx={3.5}
                    fill={`url(#${uid}-out)`}
                  />
                  <text
                    x={cx}
                    y={midY + hOut + 9}
                    textAnchor="middle"
                    className="fill-[#DC4F5D] text-[7.5px] font-semibold"
                  >
                    -{formatCompactMoney(d.outflow)}
                  </text>
                </>
              )}
              <text
                x={cx}
                y={height - 4}
                textAnchor="middle"
                className={`text-[8px] ${
                  isHovered
                    ? "fill-[#5B5CE6] font-semibold"
                    : "fill-[#667085] dark:fill-slate-400"
                }`}
              >
                {d.label}
              </text>
            </g>
          );
        })}

        {data.length > 1 && (
          <polyline
            fill="none"
            stroke="#5B5CE6"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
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
              r={hoverIdx === i ? 3.5 : 2.3}
              fill="#FFFFFF"
              stroke="#5B5CE6"
              strokeWidth="1.5"
            />
          );
        })}
      </svg>

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1 text-[10.5px] dark:border-[#242942] dark:bg-[#0B0D17]">
          <strong className="text-[#17182B] dark:text-white">{active.label}</strong>
          <span className="text-[#16A36A]">+{formatBRL(active.inflow)}</span>
          <span className="text-[#DC4F5D]">-{formatBRL(active.outflow)}</span>
          <span className="font-semibold text-[#5B5CE6]">
            Líq: {formatBRL(active.inflow - active.outflow)}
          </span>
        </div>
      )}
    </div>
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
  const uid = useId().replace(/:/g, "");

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-xs text-[#667085] dark:text-slate-400">
        Sem registros de vendas para o período selecionado.
      </div>
    );
  }

  const width = 540;
  const height = 188;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 20;
  const padBottom = 26;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const vals = data.flatMap((d) =>
    mode === "daily"
      ? [d.sales_total, d.auto_daily_goal ?? 0]
      : [d.cumulative_sales, d.cumulative_goal ?? 0],
  );
  const maxVal = Math.max(100, ...vals) * 1.18;
  const stepX = chartW / Math.max(1, data.length);
  const barW = Math.min(18, Math.max(5, stepX * 0.44));
  const labelStride = Math.max(1, Math.ceil(data.length / 8));
  const valueStride = data.length <= 12 ? 1 : Math.ceil(data.length / 9);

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

  const firstX = padLeft + stepX / 2;
  const lastX = padLeft + stepX * (data.length - 1) + stepX / 2;
  const baseY = padTop + chartH;
  const cumArea = `${firstX},${baseY} ${cumLine} ${lastX},${baseY}`;

  const totalPeriodSales = data.reduce((acc, d) => acc + d.sales_total, 0);
  const totalPeriodGoal = data.reduce((acc, d) => acc + (d.auto_daily_goal ?? 0), 0);
  const avgSalesDay = totalPeriodSales / Math.max(1, data.length);
  const active = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-[#667085] dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#5B5CE6]" />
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
            className={`rounded-md px-2.5 py-0.5 text-[10px] font-medium transition ${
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
            className={`rounded-md px-2.5 py-0.5 text-[10px] font-medium transition ${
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
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none overflow-visible">
          <defs>
            <linearGradient id={`${uid}-bar`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6D6FF2" />
              <stop offset="100%" stopColor="#5B5CE6" stopOpacity="0.72" />
            </linearGradient>
            <linearGradient id={`${uid}-bar-hit`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16A36A" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#16A36A" stopOpacity="0.58" />
            </linearGradient>
            <linearGradient id={`${uid}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5B5CE6" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#5B5CE6" stopOpacity="0.01" />
            </linearGradient>
          </defs>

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
                  strokeWidth={0.85}
                  strokeDasharray={t === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#98A2B3] text-[8px] dark:fill-slate-500"
                >
                  {formatCompactMoney(t * maxVal)}
                </text>
              </g>
            );
          })}

          {mode === "daily" ? (
            data.map((d, i) => {
              const cx = padLeft + stepX * i + stepX / 2;
              const h = d.sales_total > 0 ? Math.max(3, (d.sales_total / maxVal) * chartH) : 1.5;
              const yBar = yFor(d.sales_total);
              const metGoal =
                d.auto_daily_goal !== null && d.auto_daily_goal > 0 && d.sales_total >= d.auto_daily_goal;
              const showNum =
                hoverIdx === i || (d.sales_total > 0 && (i % valueStride === 0 || i === data.length - 1));
              return (
                <g key={d.date_iso}>
                  {hoverIdx === i && (
                    <rect
                      x={cx - stepX * 0.4}
                      y={padTop - 4}
                      width={stepX * 0.8}
                      height={chartH + 8}
                      rx={6}
                      className="fill-[#ECECFF]/65 dark:fill-[#5B5CE6]/10"
                    />
                  )}
                  <rect
                    x={cx - barW / 2}
                    y={d.sales_total > 0 ? yBar : baseY - 1.5}
                    width={barW}
                    height={h}
                    rx={4}
                    fill={metGoal ? `url(#${uid}-bar-hit)` : `url(#${uid}-bar)`}
                    className="cursor-pointer transition-opacity hover:opacity-100"
                    onMouseEnter={() => setHoverIdx(i)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => onSelectDate?.(d.date_iso)}
                  />
                  {showNum && (
                    <text
                      x={cx}
                      y={Math.max(10, yBar - 5)}
                      textAnchor="middle"
                      className={`text-[7.5px] font-semibold ${
                        hoverIdx === i
                          ? "fill-[#5B5CE6]"
                          : "fill-[#667085] dark:fill-slate-300"
                      }`}
                    >
                      {formatCompactMoney(d.sales_total)}
                    </text>
                  )}
                </g>
              );
            })
          ) : (
            <>
              {data.length > 1 && <polygon fill={`url(#${uid}-area)`} points={cumArea} />}
              <polyline
                fill="none"
                stroke="#5B5CE6"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={cumLine}
              />
            </>
          )}

          {hasSufficientHistory && goalPoints && (
            <polyline
              fill="none"
              stroke="#D99418"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeDasharray="4 3"
              opacity={0.85}
              points={goalPoints}
            />
          )}

          {data.map((d, i) => {
            const cx = padLeft + stepX * i + stepX / 2;
            const showLabel = i % labelStride === 0 || i === data.length - 1;
            const showCumNum =
              mode === "cumulative" &&
              (hoverIdx === i || i % valueStride === 0 || i === data.length - 1);
            return (
              <g key={`x-${d.date_iso}`}>
                {mode === "cumulative" && (
                  <>
                    <circle
                      cx={cx}
                      cy={yFor(d.cumulative_sales)}
                      r={hoverIdx === i ? 4 : 2.5}
                      fill="#FFFFFF"
                      stroke="#5B5CE6"
                      strokeWidth="1.8"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoverIdx(i)}
                      onMouseLeave={() => setHoverIdx(null)}
                      onClick={() => onSelectDate?.(d.date_iso)}
                    />
                    {showCumNum && (
                      <text
                        x={cx}
                        y={Math.max(10, yFor(d.cumulative_sales) - 7)}
                        textAnchor="middle"
                        className="fill-[#5B5CE6] text-[7.5px] font-semibold dark:fill-indigo-300"
                      >
                        {formatCompactMoney(d.cumulative_sales)}
                      </text>
                    )}
                  </>
                )}
                {showLabel && (
                  <text
                    x={cx}
                    y={height - 6}
                    textAnchor="middle"
                    className={`text-[8px] ${
                      hoverIdx === i
                        ? "fill-[#5B5CE6] font-semibold"
                        : "fill-[#667085] dark:fill-slate-400"
                    }`}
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

      {/* Faixa resumo de números no pé do gráfico para leitura imediata */}
      <div className="grid grid-cols-3 gap-2 border-t border-[#E6E8F0] pt-2.5 text-[11px] dark:border-[#242942]">
        <div className="rounded-lg bg-[#F7F8FC] px-2.5 py-1.5 dark:bg-[#0B0D17]">
          <span className="block text-[9.5px] text-[#667085]">Total no período</span>
          <strong className="text-[#17182B] dark:text-white">{formatBRL(totalPeriodSales)}</strong>
        </div>
        <div className="rounded-lg bg-[#F7F8FC] px-2.5 py-1.5 dark:bg-[#0B0D17]">
          <span className="block text-[9.5px] text-[#667085]">Média diária real</span>
          <strong className="text-[#5B5CE6] dark:text-indigo-300">{formatBRL(avgSalesDay)}</strong>
        </div>
        <div className="rounded-lg bg-[#F7F8FC] px-2.5 py-1.5 dark:bg-[#0B0D17]">
          <span className="block text-[9.5px] text-[#667085]">
            {hasSufficientHistory ? "Atingimento da meta" : "Dias analisados"}
          </span>
          <strong className="text-[#17182B] dark:text-white">
            {hasSufficientHistory && totalPeriodGoal > 0
              ? `${((totalPeriodSales / totalPeriodGoal) * 100).toFixed(1)}%`
              : `${data.length} dia(s)`}
          </strong>
        </div>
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

  const width = 420;
  const height = 158;
  const padLeft = 46;
  const padRight = 10;
  const padTop = 18;
  const padBottom = 24;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const maxVal =
    Math.max(100, ...data.flatMap((d) => [d.realized_paid, d.committed, d.estimated])) * 1.15;
  const stepX = chartW / Math.max(1, data.length);
  const subBarW = Math.min(13, Math.max(4, (stepX * 0.65) / 3));

  const active = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#667085] dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#DC4F5D]" /> Pago
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#D99418]" /> Lançado
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#98A2B3]" /> Estimado
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none overflow-visible">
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
                strokeWidth={0.85}
                strokeDasharray={t === 0 ? undefined : "3 3"}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-[#98A2B3] text-[8px] dark:fill-slate-500"
              >
                {formatCompactMoney(t * maxVal)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const gx = padLeft + stepX * i + stepX / 2;
          const hPaid = d.realized_paid > 0 ? Math.max(2.5, (d.realized_paid / maxVal) * chartH) : 1.5;
          const hComm = d.committed > 0 ? Math.max(2.5, (d.committed / maxVal) * chartH) : 1.5;
          const hEst = d.estimated > 0 ? Math.max(2.5, (d.estimated / maxVal) * chartH) : 1.5;
          const topY = padTop + chartH - Math.max(hPaid, hComm, hEst);
          const peakVal = Math.max(d.realized_paid, d.committed, d.estimated);
          return (
            <g
              key={d.label}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              onClick={() => onBarClick?.()}
            >
              <rect
                x={gx - subBarW * 1.5 - 1.5}
                y={padTop + chartH - hPaid}
                width={subBarW}
                height={hPaid}
                rx={3}
                fill="#DC4F5D"
                opacity={0.82}
              />
              <rect
                x={gx - subBarW * 0.5}
                y={padTop + chartH - hComm}
                width={subBarW}
                height={hComm}
                rx={3}
                fill="#D99418"
                opacity={0.85}
              />
              <rect
                x={gx + subBarW * 0.5 + 1.5}
                y={padTop + chartH - hEst}
                width={subBarW}
                height={hEst}
                rx={3}
                fill="#98A2B3"
                opacity={0.65}
              />
              {peakVal > 0 && (
                <text
                  x={gx}
                  y={Math.max(10, topY - 4)}
                  textAnchor="middle"
                  className="fill-[#667085] text-[7.5px] font-semibold dark:fill-slate-300"
                >
                  {formatCompactMoney(peakVal)}
                </text>
              )}
              <text
                x={gx}
                y={height - 4}
                textAnchor="middle"
                className="fill-[#667085] text-[8px] dark:fill-slate-400"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1 text-[10.5px] dark:border-[#242942] dark:bg-[#0B0D17]">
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
  const maxQty = Math.max(1, ...series.map((s) => s.lost_qty)) * 1.18;
  const width = 420;
  const height = 148;
  const padLeft = 34;
  const padRight = 10;
  const padTop = 18;
  const padBottom = 22;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const stepX = chartW / Math.max(1, series.length);
  const barW = Math.min(18, Math.max(6, stepX * 0.45));
  const active = hoverIdx !== null ? series[hoverIdx] : null;
  const sectorTotal = bySector.reduce((acc, s) => acc + s.value, 0);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-[#667085] dark:text-slate-400">
          Taxa atual de perda:{" "}
          <strong
            className={
              limitPct !== null && lossPct > limitPct
                ? "text-[#DC4F5D]"
                : "text-[#17182B] dark:text-white"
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
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none overflow-visible">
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
                  strokeWidth={0.85}
                  strokeDasharray={t === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 5}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#98A2B3] text-[8px] dark:fill-slate-500"
                >
                  {Math.round(t * maxQty)}
                </text>
              </g>
            );
          })}
          {series.map((s, i) => {
            const cx = padLeft + stepX * i + stepX / 2;
            const h = s.lost_qty > 0 ? Math.max(2.5, (s.lost_qty / maxQty) * chartH) : 1.5;
            const yBar = padTop + chartH - h;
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
                  y={yBar}
                  width={barW}
                  height={h}
                  rx={3.5}
                  fill="#D99418"
                  className="opacity-80 transition hover:opacity-100"
                />
                {s.lost_qty > 0 && (
                  <text
                    x={cx}
                    y={Math.max(10, yBar - 4)}
                    textAnchor="middle"
                    className="fill-[#B0730A] text-[7.5px] font-semibold dark:fill-amber-300"
                  >
                    {formatNumber(s.lost_qty, 0)}
                  </text>
                )}
                <text
                  x={cx}
                  y={height - 4}
                  textAnchor="middle"
                  className="fill-[#667085] text-[8px] dark:fill-slate-400"
                >
                  {s.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}

      {active && (
        <div className="flex items-center justify-between rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-1 text-[10.5px] dark:border-[#242942] dark:bg-[#0B0D17]">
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
                  <strong className="text-[#17182B] dark:text-white">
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
