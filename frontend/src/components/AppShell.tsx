import { useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  ShoppingCart,
  Users,
  Tag,
  ShoppingBag,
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
  Bell,
  Search,
  CheckCircle2,
  Sun,
  Moon,
  UploadCloud,
  ExternalLink,
} from "lucide-react";

import { useAuth } from "../features/auth/AuthContext";
import { useTheme } from "../features/theme/ThemeContext";
import { apiRequest } from "../lib/api";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: string;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  priority: string;
  is_resolved: boolean;
  created_at: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Visão Geral", icon: LayoutDashboard },
  { to: "/vendas", label: "Vendas & Pedidos", icon: ShoppingCart, permission: "orders:read" },
  { to: "/clientes", label: "Clientes (CRM)", icon: Users, permission: "customers:read" },
  { to: "/produtos", label: "Produtos & Preços", icon: Tag, permission: "products:read" },
  { to: "/compras", label: "Compras", icon: ShoppingBag, permission: "purchasing:read" },
  { to: "/producao", label: "Produção", icon: Factory, permission: "production:read" },
  { to: "/estoque", label: "Estoque & Perdas", icon: Boxes, permission: "inventory:read" },
  { to: "/entregas", label: "Logística & Rotas", icon: Truck, permission: "deliveries:read" },
  { to: "/financeiro", label: "Financeiro & ROI", icon: Wallet, permission: "finance:read" },
  { to: "/inteligencia", label: "BI, ABC & Metas", icon: Target, permission: "intelligence:read" },
  { to: "/automacoes", label: "Importação & OFX", icon: UploadCloud, permission: "finance:read" },
  { to: "/admin/equipe", label: "Equipe & Perfis", icon: ShieldCheck, permission: "users:read" },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings, permission: "settings:read" },
  { to: "/admin/auditoria", label: "Auditoria", icon: FileSearch, permission: "audit:read" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, hasPermission, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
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
    (item) => !item.permission || hasPermission(item.permission),
  );
  const currentPageTitle =
    visibleNav.find((item) =>
      item.to === "/" ? location.pathname === "/" : location.pathname.startsWith(item.to),
    )?.label ?? "Visão Geral";

  const handleQuickSearch = (term: string) => {
    setSearchTerm(term);
    const match = visibleNav.find((n) =>
      n.label.toLowerCase().includes(term.trim().toLowerCase()),
    );
    if (term.trim().length >= 3 && match) {
      navigate(match.to);
    }
  };

  const renderLinks = () => (
    <nav className="flex-1 space-y-0.5 overflow-y-auto py-2">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `group relative flex items-center gap-3 px-5 py-2 text-[13px] font-medium transition ${
                isActive
                  ? "font-semibold text-[#2D60FF] dark:text-sky-400"
                  : "text-[#8A94A6] hover:text-[#343C6A] dark:text-slate-400 dark:hover:text-slate-100"
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute left-0 top-1 bottom-1 w-1 rounded-r-md bg-[#2D60FF] dark:bg-sky-400" />
                )}
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </>
            )}
          </NavLink>
        );
      })}
      <NavLink
        to="/portal"
        onClick={() => setMobileOpen(false)}
        className="mt-2 flex items-center gap-3 px-5 py-2 text-[12px] font-medium text-[#718EBF] hover:text-[#2D60FF] dark:text-slate-400 dark:hover:text-sky-400"
      >
        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
        <span>Portal Cliente (B2B)</span>
      </NavLink>
    </nav>
  );

  const initials = (user?.full_name ?? "AD")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  return (
    <div className="flex min-h-screen bg-[#F5F7FA] text-[#343C6A] dark:bg-[#0B1120] dark:text-slate-100">
      {/* Sidebar Compacta */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-[#E6EFF5] bg-white dark:border-slate-800 dark:bg-[#111827] lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-[#E6EFF5] px-5 dark:border-slate-800">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#4C49ED] to-[#0A06F4] text-white">
            <Snowflake className="h-4 w-4" />
          </div>
          <p className="text-base font-extrabold tracking-tight text-[#343C6A] dark:text-white">
            IceDash.
          </p>
        </div>
        {renderLinks()}
        <div className="border-t border-[#E6EFF5] p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5F7FA] px-3 py-2 text-xs font-semibold text-[#718EBF] transition hover:bg-rose-50 hover:text-[#FE5C73] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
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
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-2xl dark:bg-[#111827]">
            <div className="flex h-14 items-center justify-between border-b border-[#E6EFF5] px-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#4C49ED] to-[#0A06F4] text-white">
                  <Snowflake className="h-4 w-4" />
                </div>
                <span className="text-base font-extrabold text-[#343C6A] dark:text-white">
                  IceDash.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1 text-[#718EBF] hover:bg-[#F5F7FA] dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderLinks()}
          </aside>
        </div>
      )}

      {/* Área Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#E6EFF5] bg-white/95 px-4 backdrop-blur-xs dark:border-slate-800 dark:bg-[#111827]/95 sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-full bg-[#F5F7FA] p-2 text-[#343C6A] dark:bg-slate-800 dark:text-slate-200 lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-base font-bold text-[#343C6A] dark:text-white sm:text-lg">
              {currentPageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[#8BA3CB]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => handleQuickSearch(e.target.value)}
                placeholder="Ir para módulo..."
                className="w-48 rounded-full border border-transparent bg-[#F5F7FA] py-1.5 pl-8 pr-3 text-xs text-[#343C6A] placeholder-[#8BA3CB] focus:border-[#2D60FF]/40 focus:outline-none dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {/* Alternar Modo Claro / Escuro */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "Ativar Modo Claro" : "Ativar Modo Escuro"}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F5F7FA] text-[#718EBF] transition hover:text-[#2D60FF] dark:bg-slate-800 dark:text-amber-400"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {hasPermission("settings:read") && (
              <button
                type="button"
                onClick={() => navigate("/admin/configuracoes")}
                title="Configurações"
                className="hidden h-8 w-8 items-center justify-center rounded-full bg-[#F5F7FA] text-[#718EBF] transition hover:text-[#2D60FF] dark:bg-slate-800 dark:text-slate-300 sm:flex"
              >
                <Settings className="h-4 w-4" />
              </button>
            )}

            {/* Alertas */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                title="Alertas e Notificações"
                className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#F5F7FA] text-[#FE5C73] transition hover:bg-rose-50 dark:bg-slate-800"
              >
                <Bell className="h-4 w-4" />
                {notifications.length > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#FE5C73]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#E6EFF5] bg-white p-3.5 shadow-xl dark:border-slate-800 dark:bg-[#111827] sm:w-80">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#343C6A] dark:text-white">
                      Alertas ({notifications.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] text-[#718EBF]"
                    >
                      Fechar
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-3 text-center text-xs text-[#718EBF]">
                      Nenhum alerta pendente.
                    </p>
                  ) : (
                    <div className="max-h-64 space-y-1.5 overflow-y-auto">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className="flex items-start justify-between gap-2 rounded-xl bg-[#F5F7FA] p-2.5 dark:bg-slate-800/80"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#343C6A] dark:text-white">
                              {n.title}
                            </p>
                            <p className="text-[11px] text-[#718EBF] dark:text-slate-400">
                              {n.message}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => resolveNotif.mutate(n.id)}
                            className="shrink-0 p-1 text-[#16DBAA]"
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
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#4C49ED] to-[#0A06F4] text-[11px] font-bold text-white"
            >
              {initials}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-3 sm:p-5">{children}</main>
      </div>
    </div>
  );
}
