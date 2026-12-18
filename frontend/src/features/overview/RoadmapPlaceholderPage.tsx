import { Layers } from "lucide-react";

export function RoadmapPlaceholderPage({
  title,
  phase,
  description,
}: {
  title: string;
  phase: string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 text-[#5B5CE6]">
        <Layers className="h-6 w-6" />
      </div>
      <span className="mt-4 inline-block rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
        {phase}
      </span>
      <h1 className="mt-3 text-xl font-bold text-slate-900">{title}</h1>
      <p className="mx-auto mt-2 max-w-lg text-xs text-slate-500">{description}</p>
    </div>
  );
}
