import { useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  ShoppingCart,
  Factory,
  Truck,
  Wallet,
  BarChart2,
  Sliders,
  LogOut,
  Menu,
  X,
  Snowflake,
  Bell,
  CheckCircle2,
  Sun,
  Moon,
  Plus,
} from "lucide-react";

import { useAuth } from "../features/auth/AuthContext";
import { useTheme } from "../features/theme/ThemeContext";
import { apiRequest } from "../lib/api";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutGrid;
  permissions?: string[];
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  is_resolved: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Painel", icon: LayoutGrid },
  {
    to: "/vendas",
    label: "Vendas",
    icon: ShoppingCart,
    permissions: ["orders:read", "customers:read", "products:read"],
  },
  {
    to: "/operacao",
    label: "Operação",
    icon: Factory,
    permissions: ["production:read", "inventory:read", "purchasing:read", "quality:read"],
  },
  {
    to: "/entregas",
    label: "Entregas",
    icon: Truck,
    permissions: ["deliveries:read", "vehicles:read"],
  },
  {
    to: "/financeiro",
    label: "Financeiro",
    icon: Wallet,
    permissions: ["finance:read", "investments:read", "costing:read"],
  },
  {
    to: "/relatorios",
    label: "Relatórios",
    icon: BarChart2,
    permissions: ["reports:read", "goals:read", "intelligence:read"],
  },
  {
    to: "/sistema",
    label: "Sistema",
    icon: Sliders,
    permissions: ["users:read", "settings:read", "audit:read"],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, hasPermission, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const canReadAlerts = hasPermission("intelligence:read");
  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: () => apiRequest<NotificationItem[]>("/operations/notifications"),
    enabled: canReadAlerts,
    refetchInterval: 45_000,
  });

  const resolveNotif = useMutation({
    mutationFn: (id: string) =>
      apiRequest<NotificationItem>(`/operations/notifications/${id}/resolve`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  });

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.permissions || item.permissions.some((p) => hasPermission(p)),
  );

  const currentPageTitle =
    visibleNav.find((item) =>
      item.to === "/" ? location.pathname === "/" : location.pathname.startsWith(item.to),
    )?.label ?? "Painel";

  const initials = (user?.full_name ?? "AD")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const renderLinks = () => (
    <nav className="flex-1 space-y-1 px-2.5 py-3">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition ${
                isActive
                  ? "bg-white/15 font-semibold text-white dark:bg-blue-600/20 dark:text-sky-300"
                  : "text-blue-100/80 hover:bg-white/10 hover:text-white dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.6} />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F3F6FA] text-slate-800 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Sidebar Corporativa ERP (Azul sóbrio no claro / Slate no escuro) */}
      <aside className="hidden w-52 shrink-0 flex-col bg-[#17479E] text-white dark:border-r dark:border-slate-800 dark:bg-[#0F172A] lg:flex">
        <div className="flex h-13 items-center gap-2.5 border-b border-white/10 px-4 dark:border-slate-800">
          <Snowflake className="h-4 w-4 text-sky-200" strokeWidth={1.7} />
          <span className="text-sm font-bold tracking-tight">Gelo ERP</span>
        </div>

        {renderLinks()}

        <div className="border-t border-white/10 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-blue-100/80 transition hover:bg-white/10 hover:text-white dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
            Sair
          </button>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-60 flex-col bg-[#17479E] text-white shadow-xl dark:bg-[#0F172A]">
            <div className="flex h-13 items-center justify-between border-b border-white/10 px-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Snowflake className="h-4 w-4 text-sky-200" strokeWidth={1.7} />
                <span className="text-sm font-bold">Gelo ERP</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1 text-blue-100 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderLinks()}
            <div className="border-t border-white/10 p-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => void logout()}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-blue-100 hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sair ({user?.full_name})
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Área Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-13 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-[#111827] sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300 lg:hidden"
              aria-label="Menu"
            >
              <Menu className="h-4 w-4" strokeWidth={1.6} />
            </button>
            <h1 className="truncate text-sm font-bold text-slate-800 dark:text-white sm:text-base">
              {currentPageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {hasPermission("orders:create") && (
              <button
                type="button"
                onClick={() => navigate("/vendas")}
                className="inline-flex items-center gap-1 rounded-lg bg-[#17479E] px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span className="hidden sm:inline">Nova Venda</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "Modo Claro" : "Modo Escuro"}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-100 dark:border-slate-700 dark:text-amber-400 dark:hover:bg-slate-800"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" strokeWidth={1.6} />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.6} />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                title="Alertas"
                className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" strokeWidth={1.6} />
                {notifications.length > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-rose-500" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-lg border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-[#111827] sm:w-80">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold">Alertas ({notifications.length})</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] text-slate-400"
                    >
                      Fechar
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-2 text-center text-xs text-slate-400">Sem alertas pendentes.</p>
                  ) : (
                    <div className="max-h-60 space-y-1.5 overflow-y-auto">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className="flex items-start justify-between gap-2 rounded-md bg-slate-50 p-2 dark:bg-slate-800/70"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">{n.title}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {n.message}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => resolveNotif.mutate(n.id)}
                            className="shrink-0 p-1 text-emerald-600"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div
              title={`${user?.full_name} (${user?.email})`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#17479E] text-[11px] font-bold text-white dark:bg-blue-600"
            >
              {initials}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] min-w-0 flex-1 p-3 sm:p-5">
          {children}
        </main>
      </div>
    </div>
  );
}
