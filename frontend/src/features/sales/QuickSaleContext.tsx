import { createContext, useContext, useState, type ReactNode } from "react";

interface QuickSaleContextValue {
  open: boolean;
  openQuickSale: () => void;
  closeQuickSale: () => void;
}

const QuickSaleContext = createContext<QuickSaleContextValue | null>(null);

export function QuickSaleProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <QuickSaleContext.Provider
      value={{
        open,
        openQuickSale: () => setOpen(true),
        closeQuickSale: () => setOpen(false),
      }}
    >
      {children}
    </QuickSaleContext.Provider>
  );
}

export function useQuickSale() {
  const ctx = useContext(QuickSaleContext);
  if (!ctx) throw new Error("useQuickSale deve ser usado dentro de QuickSaleProvider.");
  return ctx;
}
