import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { LoginAndBootstrapPage } from "./features/auth/LoginAndBootstrapPage";
import { FinanceAndCapexPage } from "./features/finance/FinanceAndCapexPage";
import { RelatoriosWorkspace } from "./features/intelligence/RelatoriosWorkspace";
import { LogisticsAndFleetPage } from "./features/logistics/LogisticsAndFleetPage";
import { DashboardPage } from "./features/overview/DashboardPage";
import { PortalPage } from "./features/portal/PortalPage";
import { OperacaoWorkspace } from "./features/production/OperacaoWorkspace";
import { VendasWorkspace } from "./features/sales/VendasWorkspace";
import { SistemaWorkspace } from "./features/settings/SistemaWorkspace";
import { ThemeProvider } from "./features/theme/ThemeContext";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function InternalShellRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F6FA] text-xs font-medium text-slate-500 dark:bg-[#0B1120] dark:text-slate-400">
        Carregando sistema...
      </div>
    );
  }

  if (!user) {
    return <LoginAndBootstrapPage />;
  }

  return (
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
