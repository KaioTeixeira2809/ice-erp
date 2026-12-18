import { formatBRL } from "../lib/format";

export interface DivergingPoint {
  label: string;
  inflow: number;
  outflow: number;
}

/**
 * Gráfico divergente minimalista estilo Procfy:
 * barras verdes acima de zero (entradas), barras corais abaixo (saídas) e linha de saldo líquido.
 */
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
              className="fill-slate-400 text-[8.5px] dark:fill-slate-500"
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
              fill="#10b981"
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
              fill="#f43f5e"
              className="opacity-85 hover:opacity-100"
            >
              <title>{`${d.label} — Saídas: ${formatBRL(d.outflow)}`}</title>
            </rect>
            <text
              x={cx}
              y={height - 4}
              textAnchor="middle"
              className="fill-slate-400 text-[8.5px] dark:fill-slate-500"
            >
              {d.label}
            </text>
          </g>
        );
      })}

      {data.length > 1 && (
        <polyline
          fill="none"
          className="stroke-slate-700 dark:stroke-slate-200"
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
            className="fill-slate-800 dark:fill-white"
          >
            <title>{`${d.label} — Líquido: ${formatBRL(d.inflow - d.outflow)}`}</title>
          </circle>
        );
      })}
    </svg>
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
          className="stroke-slate-100 dark:stroke-slate-800"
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
        <span className="text-sm font-semibold text-slate-800 dark:text-white">
          {percent.toFixed(0)}%
        </span>
        <span className="text-[9px] text-slate-400">{label}</span>
      </div>
    </div>
  );
}

const SLICE_COLORS = ["#5B5CE6", "#10B981", "#F59E0B", "#64748B", "#F43F5E"];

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
      <div className="flex h-28 items-center justify-center text-[11px] text-slate-400">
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
              <span className="truncate text-slate-600 dark:text-slate-300">{s.label}</span>
            </span>
            <span className="shrink-0 font-medium text-slate-500">
              {Math.round((s.value / total) * 100)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
