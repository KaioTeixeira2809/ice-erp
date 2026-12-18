import { formatBRL } from "../lib/format";

export interface ComboSeriesPoint {
  label: string;
  barValue: number;
  lineValue: number;
}

/**
 * Gráfico ERP escalável via viewBox (acompanha zoom de aproximação/distância sem distorcer).
 */
export function ErpComboBarLineChart({
  data,
  barLabel,
  lineLabel,
}: {
  data: ComboSeriesPoint[];
  barLabel: string;
  lineLabel: string;
}) {
  const width = 560;
  const height = 210;
  const padLeft = 62;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 28;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(100, ...data.flatMap((d) => [d.barValue, d.lineValue]));
  const stepX = data.length > 0 ? chartW / data.length : chartW;
  const barW = Math.min(34, Math.max(14, stepX * 0.45));

  const linePoints = data
    .map((d, i) => {
      const cx = padLeft + stepX * i + stepX / 2;
      const cy = padTop + chartH - (d.lineValue / maxVal) * chartH;
      return `${cx},${cy}`;
    })
    .join(" ");

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-blue-600 dark:bg-sky-500" />
          {barLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 bg-amber-500" />
          {lineLabel}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none overflow-visible"
        role="img"
        aria-label={`${barLabel} e ${lineLabel}`}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padTop + chartH * (1 - ratio);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[9px] dark:fill-slate-500"
              >
                {formatBRL(maxVal * ratio).replace(",00", "")}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padLeft + stepX * i + stepX / 2;
          const bh = Math.max(2, (d.barValue / maxVal) * chartH);
          const by = padTop + chartH - bh;
          return (
            <g key={d.label}>
              <rect
                x={cx - barW / 2}
                y={by}
                width={barW}
                height={bh}
                rx={3}
                className="fill-blue-600/90 transition-opacity hover:opacity-80 dark:fill-sky-500"
              >
                <title>{`${d.label} — ${barLabel}: ${formatBRL(d.barValue)}`}</title>
              </rect>
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] dark:fill-slate-400"
              >
                {d.label}
              </text>
            </g>
          );
        })}

        {data.length > 1 && (
          <polyline
            fill="none"
            stroke="#f59e0b"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={linePoints}
          />
        )}

        {data.map((d, i) => {
          const cx = padLeft + stepX * i + stepX / 2;
          const cy = padTop + chartH - (d.lineValue / maxVal) * chartH;
          return (
            <circle
              key={`pt-${d.label}`}
              cx={cx}
              cy={cy}
              r={3.5}
              className="fill-amber-500 stroke-white dark:stroke-slate-900"
              strokeWidth="1.5"
            >
              <title>{`${d.label} — ${lineLabel}: ${formatBRL(d.lineValue)}`}</title>
            </circle>
          );
        })}
      </svg>
    </div>
  );
}

export function CircularGoalRing({
  percent,
  label = "atingimento",
}: {
  percent: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 44;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;

  return (
    <div className="relative h-28 w-28 shrink-0">
      <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90">
        <circle
          cx="56"
          cy="56"
          r={r}
          fill="transparent"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth="10"
        />
        <circle
          cx="56"
          cy="56"
          r={r}
          fill="transparent"
          stroke="#2563eb"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-base font-bold text-slate-800 dark:text-white">
          {percent.toFixed(1).replace(".", ",")}%
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">{label}</span>
      </div>
    </div>
  );
}

const SLICE_COLORS = ["#1d4ed8", "#0d9488", "#d97706", "#475569", "#dc2626"];

export function DonutBreakdownChart({
  slices,
  emptyLabel = "Sem dados no período",
}: {
  slices: { label: string; value: number }[];
  emptyLabel?: string;
}) {
  const valid = slices.filter((s) => s.value > 0);
  const total = valid.reduce((acc, s) => acc + s.value, 0);

  if (total <= 0) {
    return (
      <div className="flex h-36 items-center justify-center text-xs text-slate-400">
        {emptyLabel}
      </div>
    );
  }

  let cumulative = 0;
  const radius = 48;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-around">
      <div className="relative h-28 w-28 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          {valid.map((s, idx) => {
            const pct = s.value / total;
            const dash = pct * circumference;
            const offset = -cumulative * circumference;
            cumulative += pct;
            return (
              <circle
                key={s.label}
                cx="70"
                cy="70"
                r={radius}
                fill="transparent"
                stroke={SLICE_COLORS[idx % SLICE_COLORS.length]}
                strokeWidth="22"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[9px] text-slate-400">Total</span>
          <span className="text-[11px] font-bold text-slate-800 dark:text-white">
            {formatBRL(total)}
          </span>
        </div>
      </div>

      <div className="w-full space-y-1 sm:max-w-48">
        {valid.slice(0, 5).map((s, idx) => {
          const pct = Math.round((s.value / total) * 100);
          return (
            <div key={s.label} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                />
                <span className="truncate text-slate-700 dark:text-slate-300">{s.label}</span>
              </span>
              <span className="shrink-0 font-semibold text-slate-500 dark:text-slate-400">
                {pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
