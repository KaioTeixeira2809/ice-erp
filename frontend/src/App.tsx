import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { LoginAndBootstrapPage } from "./features/auth/LoginAndBootstrapPage";
import { AuditLogsPage } from "./features/iam/AuditLogsPage";
import { UsersAndRolesPage } from "./features/iam/UsersAndRolesPage";
import { Phase1HomePage } from "./features/overview/Phase1HomePage";
import { RoadmapPlaceholderPage } from "./features/overview/RoadmapPlaceholderPage";
import { CompanySettingsPage } from "./features/settings/CompanySettingsPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function AuthenticatedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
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
        <Route path="/" element={<Phase1HomePage />} />
        <Route path="/admin/equipe" element={<UsersAndRolesPage />} />
        <Route path="/admin/configuracoes" element={<CompanySettingsPage />} />
        <Route path="/admin/auditoria" element={<AuditLogsPage />} />

        <Route
          path="/roadmap/vendas"
          element={
            <RoadmapPlaceholderPage
              title="Comercial, Vendas e Pedidos"
              phase="Previsto para Fase 2"
              description="Cadastro de vendas com número automático, tipos de venda, fluxo de status 1..8, preços por cliente e integração automática com estoque e contas a receber."
            />
          }
        />
        <Route
          path="/roadmap/clientes"
          element={
            <RoadmapPlaceholderPage
              title="Clientes (CRM)"
              phase="Previsto para Fase 2"
              description="Cadastro completo de clientes, histórico de compras, preços negociados, recorrência e alertas comerciais."
            />
          }
        />
        <Route
          path="/roadmap/producao"
          element={
            <RoadmapPlaceholderPage
              title="Produção e Máquinas"
              phase="Previsto para Fase 3"
              description="Cadastro configurável de máquinas, parâmetros produtivos reais, lotes de produção, consumo de insumos e manutenções."
            />
          }
        />
        <Route
          path="/roadmap/estoque"
          element={
            <RoadmapPlaceholderPage
              title="Estoque, Movimentações e Perdas"
              phase="Previsto para Fase 3"
              description="Controle integrado separando produção própria e revenda de terceiros, inventário físico, estornos rastreáveis e ocorrências de qualidade."
            />
          }
        />
        <Route
          path="/roadmap/entregas"
          element={
            <RoadmapPlaceholderPage
              title="Logística, Entregas e Frota"
              phase="Previsto para Fase 3"
              description="Veículos, abastecimentos, entregas vinculadas a pedidos com medição de tempo de preparação vs deslocamento e pontualidade."
            />
          }
        />
        <Route
          path="/roadmap/financeiro"
          element={
            <RoadmapPlaceholderPage
              title="Financeiro, Custos, CAPEX, ROI e Payback"
              phase="Previsto para Fase 4"
              description="Contas a pagar/receber com pagamentos parciais, fluxo de caixa real vs previsto, custeio próprio vs revenda e recuperação do investimento."
            />
          }
        />
        <Route
          path="/roadmap/metas"
          element={
            <RoadmapPlaceholderPage
              title="Metas e Faróis de Desempenho"
              phase="Previsto para Fase 5"
              description="Metas manuais e sugestões automáticas explicáveis com faróis proporcionais ao ritmo esperado do período."
            />
          }
        />
        <Route
          path="/roadmap/inteligencia"
          element={
            <RoadmapPlaceholderPage
              title="Central de Inteligência Gerencial"
              phase="Previsto para Fase 5"
              description="Interpretação de indicadores, alertas priorizados com explicação transparente dos dados e recomendações de ação."
            />
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AuthenticatedRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
