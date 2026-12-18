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
        aria-label="Ajuda"
        className="ml-1 inline-flex items-center justify-center rounded-full text-slate-300 transition hover:text-[#5B5CE6] focus:outline-none dark:text-slate-600 dark:hover:text-indigo-400"
      >
        <HelpCircle className="h-3 w-3" strokeWidth={1.5} />
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-50 mb-1.5 w-52 -translate-x-1/2 rounded-lg border border-slate-200 bg-slate-800 px-2.5 py-1.5 text-[11px] font-normal leading-snug text-white shadow-md dark:border-slate-700 dark:bg-slate-900"
        >
          {text}
        </span>
      )}
    </span>
  );
}
