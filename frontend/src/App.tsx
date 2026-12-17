import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { LoginAndBootstrapPage } from "./features/auth/LoginAndBootstrapPage";
import { ImportAndReconciliationPage } from "./features/automation/ImportAndReconciliationPage";
import { ProductsAndPricingPage } from "./features/catalog/ProductsAndPricingPage";
import { CustomersPage } from "./features/crm/CustomersPage";
import { FinanceAndCapexPage } from "./features/finance/FinanceAndCapexPage";
import { AuditLogsPage } from "./features/iam/AuditLogsPage";
import { UsersAndRolesPage } from "./features/iam/UsersAndRolesPage";
import { GoalsAndIntelligencePage } from "./features/intelligence/GoalsAndIntelligencePage";
import { InventoryAndQualityPage } from "./features/inventory/InventoryAndQualityPage";
import { LogisticsAndFleetPage } from "./features/logistics/LogisticsAndFleetPage";
import { DashboardPage } from "./features/overview/DashboardPage";
import { PortalPage } from "./features/portal/PortalPage";
import { ProductionAndMachinesPage } from "./features/production/ProductionAndMachinesPage";
import { PurchasingPage } from "./features/purchasing/PurchasingPage";
import { SalesPage } from "./features/sales/SalesPage";
import { CompanySettingsPage } from "./features/settings/CompanySettingsPage";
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
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7FA] text-xs font-medium text-[#718EBF] dark:bg-[#0B1120] dark:text-slate-400">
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
        <Route path="/vendas" element={<SalesPage />} />
        <Route path="/clientes" element={<CustomersPage />} />
        <Route path="/produtos" element={<ProductsAndPricingPage />} />
        <Route path="/compras" element={<PurchasingPage />} />
        <Route path="/producao" element={<ProductionAndMachinesPage />} />
        <Route path="/estoque" element={<InventoryAndQualityPage />} />
        <Route path="/entregas" element={<LogisticsAndFleetPage />} />
        <Route path="/financeiro" element={<FinanceAndCapexPage />} />
        <Route path="/inteligencia" element={<GoalsAndIntelligencePage />} />
        <Route path="/automacoes" element={<ImportAndReconciliationPage />} />
        <Route path="/admin/equipe" element={<UsersAndRolesPage />} />
        <Route path="/admin/configuracoes" element={<CompanySettingsPage />} />
        <Route path="/admin/auditoria" element={<AuditLogsPage />} />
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
