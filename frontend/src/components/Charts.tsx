import { formatBRL } from "../lib/format";

export interface BarSeriesPoint {
  label: string;
  primary: number;
  secondary: number;
}

export function GroupedBarChart({
  data,
  primaryLabel,
  secondaryLabel,
}: {
  data: BarSeriesPoint[];
  primaryLabel: string;
  secondaryLabel: string;
}) {
  const maxVal = Math.max(10, ...data.flatMap((d) => [d.primary, d.secondary]));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-4 text-[11px] font-medium text-[#718EBF] dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#1814F3] dark:bg-sky-400" />
          {primaryLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#16DBAA]" />
          {secondaryLabel}
        </span>
      </div>

      <div className="relative h-44 w-full">
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between pb-5">
          {[1, 0.75, 0.5, 0.25, 0].map((ratio) => (
            <div key={ratio} className="flex items-center gap-2">
              <span className="w-12 text-right text-[10px] text-[#718EBF] dark:text-slate-500">
                {formatBRL(maxVal * ratio).replace(",00", "")}
              </span>
              <div className="flex-1 border-b border-dashed border-slate-200 dark:border-slate-800" />
            </div>
          ))}
        </div>

        <div className="relative z-10 flex h-full items-end justify-between gap-2 pl-14 pb-5">
          {data.map((pt) => {
            const h1 = Math.max(3, Math.round((pt.primary / maxVal) * 124));
            const h2 = Math.max(3, Math.round((pt.secondary / maxVal) * 124));
            return (
              <div key={pt.label} className="group flex flex-1 flex-col items-center gap-1.5">
                <div className="flex items-end gap-1">
                  <div
                    title={`${primaryLabel}: ${formatBRL(pt.primary)}`}
                    style={{ height: `${h1}px` }}
                    className="w-2 rounded-full bg-[#1814F3] transition-all group-hover:opacity-80 dark:bg-sky-400 sm:w-2.5"
                  />
                  <div
                    title={`${secondaryLabel}: ${formatBRL(pt.secondary)}`}
                    style={{ height: `${h2}px` }}
                    className="w-2 rounded-full bg-[#16DBAA] transition-all group-hover:opacity-80 sm:w-2.5"
                  />
                </div>
                <span className="text-[10px] font-medium text-[#718EBF] dark:text-slate-400">
                  {pt.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const SLICE_COLORS = ["#343C6A", "#FC7900", "#1814F3", "#16DBAA", "#FA00FF", "#FE5C73"];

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
      <div className="flex h-44 items-center justify-center text-xs text-[#718EBF] dark:text-slate-500">
        {emptyLabel}
      </div>
    );
  }

  let cumulative = 0;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-around">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
          {valid.map((s, idx) => {
            const pct = s.value / total;
            const dash = pct * circumference;
            const offset = -cumulative * circumference;
            cumulative += pct;
            return (
              <circle
                key={s.label}
                cx="80"
                cy="80"
                r={radius}
                fill="transparent"
                stroke={SLICE_COLORS[idx % SLICE_COLORS.length]}
                strokeWidth="26"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] text-[#718EBF] dark:text-slate-400">Total</span>
          <span className="text-[11px] font-bold text-[#343C6A] dark:text-white">
            {formatBRL(total)}
          </span>
        </div>
      </div>

      <div className="w-full space-y-1.5 sm:max-w-44">
        {valid.slice(0, 5).map((s, idx) => {
          const pct = Math.round((s.value / total) * 100);
          return (
            <div key={s.label} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                />
                <span className="truncate font-medium text-[#343C6A] dark:text-slate-200">
                  {s.label}
                </span>
              </span>
              <span className="shrink-0 font-semibold text-[#718EBF] dark:text-slate-400">
                {pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
