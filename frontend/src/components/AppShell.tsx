import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  ShoppingCart,
  Users,
  Factory,
  Boxes,
  Truck,
  Wallet,
  Target,
  Settings,
  ShieldCheck,
  FileSearch,
  LogOut,
  Menu,
  X,
  Snowflake,
  Sparkles,
} from "lucide-react";

import { useAuth } from "../features/auth/AuthContext";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: string;
  phaseBadge?: string;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Principal",
    items: [
      { to: "/", label: "Visão Geral", icon: LayoutDashboard },
      { to: "/roadmap/inteligencia", label: "Inteligência Gerencial", icon: Sparkles, phaseBadge: "F5" },
    ],
  },
  {
    title: "Comercial & Suprimentos",
    items: [
      { to: "/roadmap/vendas", label: "Vendas & Pedidos", icon: ShoppingCart, permission: "orders:read", phaseBadge: "F2" },
      { to: "/roadmap/clientes", label: "Clientes (CRM)", icon: Users, permission: "customers:read", phaseBadge: "F2" },
    ],
  },
  {
    title: "Operação Física",
    items: [
      { to: "/roadmap/producao", label: "Produção & Máquinas", icon: Factory, permission: "production:read", phaseBadge: "F3" },
      { to: "/roadmap/estoque", label: "Estoque & Perdas", icon: Boxes, permission: "inventory:read", phaseBadge: "F3" },
      { to: "/roadmap/entregas", label: "Logística & Frota", icon: Truck, permission: "deliveries:read", phaseBadge: "F3" },
    ],
  },
  {
    title: "Financeiro & Estratégia",
    items: [
      { to: "/roadmap/financeiro", label: "Financeiro & ROI", icon: Wallet, permission: "finance:read", phaseBadge: "F4" },
      { to: "/roadmap/metas", label: "Metas & Faróis", icon: Target, permission: "goals:read", phaseBadge: "F5" },
    ],
  },
  {
    title: "Administração",
    items: [
      { to: "/admin/equipe", label: "Usuários, Perfis & Equipe", icon: ShieldCheck, permission: "users:read" },
      { to: "/admin/configuracoes", label: "Configurações", icon: Settings, permission: "settings:read" },
      { to: "/admin/auditoria", label: "Auditoria", icon: FileSearch, permission: "audit:read" },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, hasPermission, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderLinks = () => (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter(
          (item) => !item.permission || hasPermission(item.permission),
        );
        if (visibleItems.length === 0) return null;
        return (
          <div key={group.title}>
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.title}
            </p>
            <div className="space-y-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        isActive
                          ? "bg-sky-600 text-white shadow-sm"
                          : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.phaseBadge && (
                      <span className="rounded-md bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                        {item.phaseBadge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar Desktop */}
      <aside className="hidden w-68 flex-col bg-slate-950 text-slate-100 lg:flex">
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white">
            <Snowflake className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight">ICE ERP</p>
            <p className="text-[11px] text-slate-400">Gestão Integrada</p>
          </div>
        </div>
        {renderLinks()}
        <div className="border-t border-slate-800 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{user?.full_name}</p>
              <p className="truncate text-xs text-slate-400">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col bg-slate-950 text-slate-100 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <div className="flex items-center gap-2.5">
                <Snowflake className="h-5 w-5 text-sky-400" />
                <span className="text-sm font-bold">ICE ERP</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderLinks()}
            <div className="border-t border-slate-800 p-4">
              <button
                type="button"
                onClick={() => void logout()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sair ({user?.full_name})
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Conteúdo Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-xs lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <Snowflake className="h-5 w-5 text-sky-600" />
            <span className="text-sm font-bold text-slate-900">ICE ERP</span>
          </div>
          <span className="max-w-28 truncate text-xs font-medium text-slate-500">
            {user?.full_name}
          </span>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
