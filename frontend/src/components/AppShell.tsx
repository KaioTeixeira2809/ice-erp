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
  Bell,
  Check,
  Sun,
  Moon,
  Zap,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";

import { useAuth } from "../features/auth/AuthContext";
import { useQuickSale } from "../features/sales/QuickSaleContext";
import { useTheme } from "../features/theme/ThemeContext";
import { apiRequest } from "../lib/api";
import { VylireLogo } from "./VylireLogo";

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
  const { openQuickSale } = useQuickSale();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState("");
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

  const handleQuickJump = (val: string) => {
    setQuickQuery(val);
    const hit = visibleNav.find((n) => n.label.toLowerCase().includes(val.trim().toLowerCase()));
    if (val.trim().length >= 3 && hit) navigate(hit.to);
  };

  const renderLinks = (collapsed = false) => (
    <nav className="flex-1 space-y-0.5 px-2.5 py-2">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            title={collapsed ? item.label : undefined}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center ${collapsed ? "justify-center px-2" : "gap-2.5 px-2.5"} rounded-lg py-1.5 text-[12px] transition ${
                isActive
                  ? "bg-[#ECECFF] font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300"
                  : "font-medium text-[#667085] hover:bg-[#F7F8FC] hover:text-[#17182B] dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200"
              }`
            }
          >
            <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8FC] text-[#17182B] dark:bg-[#0B0D17] dark:text-slate-200">
      {/* Sidebar Minimalista Vylire */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[#E6E8F0] bg-white transition-all duration-150 dark:border-[#242942] dark:bg-[#131626] lg:flex ${
          sidebarCollapsed ? "w-16" : "w-52"
        }`}
      >
        <div
          className={`flex h-12 items-center ${
            sidebarCollapsed ? "justify-center px-2" : "justify-between px-3.5"
          }`}
        >
          <VylireLogo variant={sidebarCollapsed ? "symbol" : "full"} size="sm" />
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              title="Recolher menu"
              className="rounded-md p-1 text-[#667085] hover:bg-[#F7F8FC] dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>

        {sidebarCollapsed ? (
          <div className="mb-2 flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              title="Expandir menu"
              className="rounded-md p-1 text-[#667085] hover:bg-[#F7F8FC] dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
            <div
              title={`${user?.full_name ?? ""} (${user?.email ?? ""})`}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#ECECFF] text-[10px] font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300"
            >
              {initials}
            </div>
          </div>
        ) : (
          <div className="mx-2.5 mb-2 flex items-center gap-2 rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] px-2.5 py-2 dark:border-[#242942] dark:bg-[#0B0D17]/60">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECECFF] text-[10px] font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold text-[#17182B] dark:text-slate-200">
                {user?.full_name}
              </p>
              <p className="truncate text-[10px] text-[#667085] dark:text-slate-400">
                {user?.email}
              </p>
            </div>
          </div>
        )}

        {renderLinks(sidebarCollapsed)}

        <div className="border-t border-[#E6E8F0] p-2.5 dark:border-[#242942]">
          <button
            type="button"
            onClick={() => void logout()}
            title="Sair"
            className={`flex w-full items-center ${
              sidebarCollapsed ? "justify-center" : "gap-2 px-2.5"
            } rounded-lg py-1.5 text-[11px] font-medium text-[#667085] transition hover:bg-rose-50 hover:text-[#DC4F5D] dark:text-slate-400 dark:hover:bg-rose-950/30`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            {!sidebarCollapsed && <span>Sair</span>}
          </button>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#17182B]/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-56 flex-col bg-white shadow-xl dark:bg-[#131626]">
            <div className="flex h-12 items-center justify-between border-b border-[#E6E8F0] px-3.5 dark:border-[#242942]">
              <VylireLogo variant="compact" size="sm" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1 text-[#667085]"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
            {renderLinks(false)}
            <div className="border-t border-[#E6E8F0] p-2.5 dark:border-[#242942]">
              <button
                type="button"
                onClick={() => void logout()}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] text-[#667085]"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                Sair
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Área Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-[#E6E8F0] bg-white/95 px-3.5 backdrop-blur-xs dark:border-[#242942] dark:bg-[#131626]/95 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md border border-[#E6E8F0] p-1 text-[#667085] dark:border-[#242942] lg:hidden"
              aria-label="Menu"
            >
              <Menu className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
            <h1 className="truncate text-sm font-semibold text-[#17182B] dark:text-white">
              {currentPageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative hidden md:block">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-3 w-3 text-[#667085]"
                strokeWidth={1.5}
              />
              <input
                type="search"
                value={quickQuery}
                onChange={(e) => handleQuickJump(e.target.value)}
                placeholder="Ir para módulo..."
                className="w-40 rounded-md border border-[#E6E8F0] bg-[#F7F8FC] py-1 pl-7 pr-2.5 text-[11px] text-[#17182B] focus:border-[#5B5CE6] focus:outline-none dark:border-[#242942] dark:bg-[#0B0D17] dark:text-slate-200"
              />
            </div>

            {hasPermission("orders:create") && (
              <button
                type="button"
                onClick={openQuickSale}
                className="inline-flex items-center gap-1 rounded-md bg-[#5B5CE6] px-2.5 py-1 text-[11px] font-medium text-white shadow-xs transition hover:bg-[#494AD4]"
              >
                <Zap className="h-3 w-3" strokeWidth={1.8} />
                <span className="hidden sm:inline">Venda rápida</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "Modo claro" : "Modo escuro"}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 dark:border-slate-700 dark:text-amber-400 dark:hover:bg-slate-800"
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" strokeWidth={1.5} />
              ) : (
                <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                title="Notificações"
                className="relative flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell className="h-3.5 w-3.5" strokeWidth={1.5} />
                {notifications.length > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-rose-500" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-800 dark:bg-[#111623]">
                  <div className="mb-2 flex items-center justify-between text-[11px]">
                    <span className="font-semibold">Alertas ({notifications.length})</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400"
                    >
                      Fechar
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-2 text-center text-[11px] text-slate-400">
                      Nenhum alerta ativo.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold">{n.title}</p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              {n.message}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => resolveNotif.mutate(n.id)}
                            className="shrink-0 p-1 text-emerald-500"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] min-w-0 flex-1 p-3 sm:p-4">
          {children}
        </main>
      </div>
    </div>
  );
}
