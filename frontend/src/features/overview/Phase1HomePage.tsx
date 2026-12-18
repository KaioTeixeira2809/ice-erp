import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Layers, Shield, Sliders, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import { apiRequest } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";

interface CompanySettings {
  company_name: string;
  stock_deduction_trigger: "on_dispatch" | "on_confirmation";
  auto_reserve_on_confirmation: boolean;
  allow_negative_stock_with_override: boolean;
  default_costing_method: string;
}

const PHASES = [
  {
    phase: "Fase 1 — Base & Segurança",
    status: "Ativa",
    summary: "Autenticação JWT/Argon2, RBAC configurável, Colaboradores, Configurações e Auditoria.",
    active: true,
  },
  {
    phase: "Fase 2 — Operação Comercial",
    status: "Próxima",
    summary: "Clientes (CRM), Produtos 5/10kg, Preços por cliente, Pedidos/Vendas e Compras.",
    active: false,
  },
  {
    phase: "Fase 3 — Operação Física",
    status: "Planejada",
    summary: "Máquinas, Lotes de produção, Estoque por origem, Veículos, Entregas e Ocorrências.",
    active: false,
  },
  {
    phase: "Fase 4 — Financeiro & ROI",
    status: "Planejada",
    summary: "Contas a pagar/receber, Fluxo de caixa real, Custos, CAPEX/OPEX, ROI e Payback.",
    active: false,
  },
  {
    phase: "Fase 5 — Gestão & Inteligência",
    status: "Planejada",
    summary: "Dashboard drill-down, Metas e faróis proporcionais, Planejamento, Relatórios e Alertas.",
    active: false,
  },
  {
    phase: "Fase 6 — Automação & Expansão",
    status: "Planejada",
    summary: "WhatsApp API oficial, Portal B2B/B2C, Mapas, Importação de planilhas e IA.",
    active: false,
  },
];

export function Phase1HomePage() {
  const { user, hasPermission } = useAuth();
  const canReadSettings = hasPermission("settings:read");

  const { data: settings } = useQuery({
    queryKey: ["company-settings"],
    queryFn: () => apiRequest<CompanySettings>("/settings"),
    enabled: canReadSettings,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Fase 1 Operacional
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            {settings?.company_name ?? "ICE ERP"} — Bem-vindo, {user?.full_name}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Estrutura modular, segurança, permissões e auditoria prontas para receber os módulos
            operacionais.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {hasPermission("users:read") && (
            <Link
              to="/admin/equipe"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-600"
            >
              Gerenciar Equipe
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          {canReadSettings && (
            <Link
              to="/admin/configuracoes"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Configurações
            </Link>
          )}
        </div>
      </div>

      {/* Cards de Status */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Shield className="h-4 w-4 text-[#5B5CE6]" />
            Seu Acesso
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-900">
            {user?.is_superuser ? "Administrador Geral" : user?.roles.map((r) => r.name).join(", ") || "Sem perfil"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {user?.permissions.length ?? 0} permissões granulares ativas
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Sliders className="h-4 w-4 text-[#5B5CE6]" />
            Regra de Baixa de Estoque
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-900">
            {settings?.stock_deduction_trigger === "on_confirmation"
              ? "Na Confirmação da Venda"
              : "Reserva + Baixa na Expedição"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {settings?.allow_negative_stock_with_override
              ? "Saldo negativo bloqueado (exceção só com permissão)"
              : "Saldo negativo estritamente bloqueado"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Layers className="h-4 w-4 text-[#5B5CE6]" />
            Arquitetura Modular
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-900">6 Fases Mapeadas</p>
          <p className="mt-1 text-xs text-slate-500">
            100% do escopo preservado sem descarte de funcionalidades
          </p>
        </div>
      </div>

      {/* Mapa de Fases */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-900">Roteiro de Implantação Modular</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PHASES.map((item) => (
            <div
              key={item.phase}
              className={`rounded-xl border p-4 ${
                item.active
                  ? "border-sky-200 bg-sky-50/70"
                  : "border-slate-200 bg-slate-50/50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">{item.phase}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    item.active
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {item.status}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
