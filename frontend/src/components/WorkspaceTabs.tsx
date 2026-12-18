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
    <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800">
      {visibleTabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
              isActive
                ? "border-[#17479E] text-[#17479E] dark:border-sky-400 dark:text-sky-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
