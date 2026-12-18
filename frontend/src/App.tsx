import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import { VylireLogo } from "./components/VylireLogo";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { LoginAndBootstrapPage } from "./features/auth/LoginAndBootstrapPage";
import { FinanceAndCapexPage } from "./features/finance/FinanceAndCapexPage";
import { RelatoriosWorkspace } from "./features/intelligence/RelatoriosWorkspace";
import { LogisticsAndFleetPage } from "./features/logistics/LogisticsAndFleetPage";
import { DashboardPage } from "./features/overview/DashboardPage";
import { PortalPage } from "./features/portal/PortalPage";
import { OperacaoWorkspace } from "./features/production/OperacaoWorkspace";
import { QuickSaleProvider } from "./features/sales/QuickSaleContext";
import { QuickSaleModal } from "./features/sales/QuickSaleModal";
import { VendasWorkspace } from "./features/sales/VendasWorkspace";
import { SistemaWorkspace } from "./features/settings/SistemaWorkspace";
import { ThemeProvider } from "./features/theme/ThemeContext";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function InternalShellRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F7F8FC] text-xs font-medium text-[#667085] dark:bg-[#0B0D17] dark:text-slate-400">
        <VylireLogo variant="full" size="md" showTagline />
        <span className="animate-pulse text-[11px]">Carregando plataforma...</span>
      </div>
    );
  }

  if (!user) {
    return <LoginAndBootstrapPage />;
  }

  return (
    <QuickSaleProvider>
      <AppShell>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/vendas" element={<VendasWorkspace />} />
          <Route path="/operacao" element={<OperacaoWorkspace />} />
          <Route path="/entregas" element={<LogisticsAndFleetPage />} />
          <Route path="/financeiro" element={<FinanceAndCapexPage />} />
          <Route path="/relatorios" element={<RelatoriosWorkspace />} />
          <Route path="/sistema" element={<SistemaWorkspace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
      <QuickSaleModal />
    </QuickSaleProvider>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/portal" element={<PortalPage />} />
              <Route path="/*" element={<InternalShellRoutes />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
