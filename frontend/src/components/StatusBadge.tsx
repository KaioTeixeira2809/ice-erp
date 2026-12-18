interface PaymentStatusBadgeProps {
  status: string;
  size?: "xs" | "sm";
}

const PAYMENT_CONFIG: Record<
  string,
  { label: string; dot: string; classes: string }
> = {
  pago: {
    label: "PAGO",
    dot: "bg-[#16A36A]",
    classes:
      "border-emerald-200 bg-emerald-50 text-[#148858] dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  paga: {
    label: "PAGO",
    dot: "bg-[#16A36A]",
    classes:
      "border-emerald-200 bg-emerald-50 text-[#148858] dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  recebida: {
    label: "PAGO",
    dot: "bg-[#16A36A]",
    classes:
      "border-emerald-200 bg-emerald-50 text-[#148858] dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  atrasado: {
    label: "ATRASADO",
    dot: "bg-[#DC4F5D]",
    classes:
      "border-rose-200 bg-rose-50 text-[#C43C4A] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300",
  },
  vencido: {
    label: "ATRASADO",
    dot: "bg-[#DC4F5D]",
    classes:
      "border-rose-200 bg-rose-50 text-[#C43C4A] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300",
  },
  pendente: {
    label: "PENDENTE",
    dot: "bg-blue-500",
    classes:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300",
  },
  aberta: {
    label: "PENDENTE",
    dot: "bg-blue-500",
    classes:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300",
  },
  parcial: {
    label: "PARCIAL",
    dot: "bg-[#D99418]",
    classes:
      "border-amber-200 bg-amber-50 text-[#B0730A] dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300",
  },
  cancelado: {
    label: "CANCELADO",
    dot: "bg-[#98A2B3]",
    classes:
      "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-600/40 dark:bg-slate-700/45 dark:text-slate-300",
  },
  cancelada: {
    label: "CANCELADO",
    dot: "bg-[#98A2B3]",
    classes:
      "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-600/40 dark:bg-slate-700/45 dark:text-slate-300",
  },
};

export function PaymentStatusBadge({ status, size = "xs" }: PaymentStatusBadgeProps) {
  const key = (status || "pendente").toLowerCase();
  const cfg = PAYMENT_CONFIG[key] ?? PAYMENT_CONFIG.pendente;
  const pad = size === "sm" ? "px-2.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-[10px]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-wide ${pad} ${cfg.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

const OPERATIONAL_CONFIG: Record<string, { label: string; classes: string }> = {
  recebido: {
    label: "Recebido",
    classes:
      "border-[#E6E8F0] bg-[#F7F8FC] text-[#475467] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200",
  },
  aguardando_confirmacao: {
    label: "Aguard. confirmação",
    classes:
      "border-[#D9D9FA] bg-[#ECECFF] text-[#4A4BD4] dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200",
  },
  confirmado: {
    label: "Confirmado",
    classes:
      "border-[#5B5CE6]/30 bg-[#5B5CE6]/10 text-[#494AD2] dark:border-[#5B5CE6]/45 dark:bg-[#5B5CE6]/20 dark:text-indigo-200",
  },
  em_preparacao: {
    label: "Em preparação",
    classes:
      "border-sky-200 bg-sky-50/80 text-sky-700 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200",
  },
  pronto: {
    label: "Pronto",
    classes:
      "border-teal-200 bg-teal-50/80 text-teal-700 dark:border-teal-500/35 dark:bg-teal-500/15 dark:text-teal-200",
  },
  saiu_entrega: {
    label: "Em entrega",
    classes:
      "border-violet-200 bg-violet-50/80 text-violet-700 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200",
  },
  entregue: {
    label: "Concluído",
    classes:
      "border-emerald-200/90 bg-white text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/30 dark:text-emerald-300",
  },
  parcialmente_atendido: {
    label: "Parcialmente atendido",
    classes:
      "border-amber-200 bg-amber-50/70 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200",
  },
  reprogramado: {
    label: "Reprogramado",
    classes:
      "border-orange-200 bg-orange-50/70 text-orange-700 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-200",
  },
  cancelado: {
    label: "Cancelado",
    classes:
      "border-slate-200 bg-slate-100 text-slate-500 line-through dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400",
  },
};

export function OperationalStatusBadge({ status, size = "xs" }: PaymentStatusBadgeProps) {
  const key = (status || "recebido").toLowerCase();
  const cfg = OPERATIONAL_CONFIG[key] ?? {
    label: status.replace(/_/g, " "),
    classes:
      "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  };
  const pad = size === "sm" ? "px-2.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-[10px]";

  return (
    <span className={`inline-flex items-center rounded-md border font-medium ${pad} ${cfg.classes}`}>
      {cfg.label}
    </span>
  );
}
