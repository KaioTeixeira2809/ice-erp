import { useState } from "react";
import { HelpCircle } from "lucide-react";

export function FieldHint({ text }: { text: string }) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label="Ajuda sobre este campo"
        className="ml-1 inline-flex items-center justify-center rounded-full text-slate-400 transition hover:text-blue-600 focus:outline-none dark:text-slate-500 dark:hover:text-sky-400"
      >
        <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.6} />
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-50 mb-1.5 w-56 -translate-x-1/2 rounded-md border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] font-normal leading-snug text-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
        >
          {text}
        </span>
      )}
    </span>
  );
}
