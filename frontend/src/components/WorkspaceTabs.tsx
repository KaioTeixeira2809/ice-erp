export interface TabDef<T extends string> {
  id: T;
  label: string;
  visible?: boolean;
}

export function WorkspaceTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: TabDef<T>[];
  active: T;
  onChange: (id: T) => void;
}) {
  const visibleTabs = tabs.filter((t) => t.visible !== false);

  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-1.5">
      {visibleTabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
              isActive
                ? "bg-[#5B5CE6] text-white shadow-2xs dark:bg-indigo-500"
                : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#131826] dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
