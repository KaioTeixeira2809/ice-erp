import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Filter,
  Kanban,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Table as TableIcon,
  Trash2,
  Truck,
  User as UserIcon,
  X,
  XCircle,
  Zap,
} from "lucide-react";

import { FieldHint } from "../../components/FieldHint";
import { OperationalStatusBadge, PaymentStatusBadge } from "../../components/StatusBadge";
import { apiRequest } from "../../lib/api";
import { buildWhatsAppUrl, formatBRL, formatDateTimeBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";
import { useQuickSale } from "./QuickSaleContext";

interface Product {
  id: string;
  sku: string;
  name: string;
  item_type: string;
  default_price: string;
}

interface Customer {
  id: string;
  name: string;
  whatsapp: string | null;
  phone: string | null;
  address: string | null;
}

interface Account {
  id: string;
  name: string;
}

interface UserOption {
  id: string;
  full_name: string;
}

interface OrderItem {
  id: string;
  product_id: string;
  product_name: string | null;
  origin_type: string;
  quantity: string;
  unit_price: string;
  subtotal: string;
}

interface Order {
  id: string;
  order_number: number;
  customer_id: string;
  customer_name: string | null;
  created_by_user_id: string | null;
  created_by_name: string | null;
  sale_type: string;
  channel: string;
  delivery_mode: string;
  status: string;
  payment_condition: string;
  payment_method: string;
  payment_status: string;
  paid_amount: string;
  remaining_amount: string;
  delivery_status: string | null;
  total_amount: string;
  stock_state: string;
  cancel_reason: string | null;
  notes: string | null;
  created_at: string;
  items: OrderItem[];
}

interface AuditEntry {
  id: string;
  action: string;
  entity_type: string;
  actor_email: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  created_at: string;
}

interface OrderFilters {
  search: string;
  start_date: string;
  end_date: string;
  order_number: string;
  customer_id: string;
  product_id: string;
  min_qty: string;
  status: string;
  payment_status: string;
  payment_method: string;
  payment_condition: string;
  created_by_user_id: string;
  sale_type: string;
  origin_type: string;
  delivery_mode: string;
  delivery_state: string;
}

const INITIAL_FILTERS: OrderFilters = {
  search: "",
  start_date: "",
  end_date: "",
  order_number: "",
  customer_id: "",
  product_id: "",
  min_qty: "",
  status: "",
  payment_status: "",
  payment_method: "",
  payment_condition: "",
  created_by_user_id: "",
  sale_type: "",
  origin_type: "",
  delivery_mode: "",
  delivery_state: "",
};

const KANBAN_COLUMNS: { key: string; label: string; accent: string }[] = [
  { key: "recebido", label: "Recebidos", accent: "border-t-slate-400" },
  {
    key: "aguardando_confirmacao",
    label: "Aguard. confirmação",
    accent: "border-t-indigo-400",
  },
  { key: "confirmado", label: "Confirmados", accent: "border-t-[#5B5CE6]" },
  { key: "em_preparacao", label: "Em preparação", accent: "border-t-sky-500" },
  { key: "pronto", label: "Prontos", accent: "border-t-teal-500" },
  { key: "saiu_entrega", label: "Em entrega", accent: "border-t-violet-500" },
  { key: "entregue", label: "Concluídos", accent: "border-t-[#16A36A]" },
];

const ALL_OPERATIONAL_STATUSES = [
  ...KANBAN_COLUMNS.map((c) => c.key),
  "parcialmente_atendido",
  "reprogramado",
];

const FILTER_LABELS: Record<keyof OrderFilters, string> = {
  search: "Busca",
  start_date: "Data inicial",
  end_date: "Data final",
  order_number: "Nº Pedido",
  customer_id: "Cliente",
  product_id: "Produto",
  min_qty: "Qtd mínima",
  status: "Status operacional",
  payment_status: "Status pagamento",
  payment_method: "Forma pagto",
  payment_condition: "Condição",
  created_by_user_id: "Responsável",
  sale_type: "Tipo venda",
  origin_type: "Origem",
  delivery_mode: "Atendimento",
  delivery_state: "Entrega",
};

export function SalesPage() {
  const { hasPermission } = useAuth();
  const { openQuickSale } = useQuickSale();
  const qc = useQueryClient();

  const canCreate = hasPermission("orders:create");
  const canUpdate = hasPermission("orders:update");
  const canCancel = hasPermission("orders:cancel");

  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showCancelledKanban, setShowCancelledKanban] = useState(false);
  const [filters, setFilters] = useState<OrderFilters>(INITIAL_FILTERS);
  const [dragOrderId, setDragOrderId] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);

  // Formulário completo dobrável (preservando todo o fluxo anterior)
  const [showFullForm, setShowFullForm] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [saleType, setSaleType] = useState("varejo");
  const [channel, setChannel] = useState("balcao");
  const [deliveryMode, setDeliveryMode] = useState("delivery");
  const [paymentCondition, setPaymentCondition] = useState("a_vista");
  const [paymentMethod, setPaymentMethod] = useState("pix");
  const [paidNow, setPaidNow] = useState(true);
  const [installments, setInstallments] = useState(1);
  const [accountId, setAccountId] = useState("");
  const [allowOverride, setAllowOverride] = useState(false);
  const [lines, setLines] = useState<{ product_id: string; origin_type: string; quantity: string }[]>([
    { product_id: "", origin_type: "own_production", quantity: "10" },
  ]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    (Object.keys(filters) as (keyof OrderFilters)[]).forEach((k) => {
      const val = filters[k].trim();
      if (val) params.set(k, val);
    });
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }, [filters]);

  const { data: orders = [], isFetching: ordersLoading } = useQuery({
    queryKey: ["orders", queryString],
    queryFn: () => apiRequest<Order[]>(`/sales/orders${queryString}`),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["crm-customers"],
    queryFn: () => apiRequest<Customer[]>("/crm/customers"),
  });

  const { data: products = [] } = useQuery({
    queryKey: ["catalog-products-ice"],
    queryFn: () => apiRequest<Product[]>("/catalog/products?item_type=finished_ice"),
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ["finance-accounts"],
    queryFn: () => apiRequest<Account[]>("/finance/accounts"),
    enabled: hasPermission("finance:read"),
  });

  const { data: users = [] } = useQuery({
    queryKey: ["iam-users-filter"],
    queryFn: () => apiRequest<UserOption[]>("/iam/users"),
    enabled: hasPermission("users:read"),
  });

  const { data: orderHistory = [] } = useQuery({
    queryKey: ["order-history", detailOrder?.id],
    queryFn: () => apiRequest<AuditEntry[]>(`/sales/orders/${detailOrder!.id}/history`),
    enabled: Boolean(detailOrder?.id),
  });

  const createOrder = useMutation({
    mutationFn: () =>
      apiRequest<Order>("/sales/orders", {
        method: "POST",
        idempotent: true,
        body: JSON.stringify({
          customer_id: customerId,
          sale_type: saleType,
          channel,
          delivery_mode: deliveryMode,
          payment_condition: paymentCondition,
          payment_method: paymentMethod,
          installments: paymentCondition === "parcelado" ? installments : 1,
          paid_now: paidNow,
          financial_account_id: accountId || undefined,
          allow_negative_override: allowOverride,
          items: lines
            .filter((l) => l.product_id && Number(l.quantity) > 0)
            .map((l) => ({
              product_id: l.product_id,
              origin_type: l.origin_type,
              quantity: l.quantity,
            })),
        }),
      }),
    onSuccess: (created) => {
      setErrorMsg(null);
      setFeedback(`Pedido #${created.order_number} registrado (${formatBRL(created.total_amount)}).`);
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["recent-orders-dash"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
      void qc.invalidateQueries({ queryKey: ["deliveries"] });
      void qc.invalidateQueries({ queryKey: ["routes-grouped"] });
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["crm-customers"] });
      void qc.invalidateQueries({ queryKey: ["finance-receivables"] });
      void qc.invalidateQueries({ queryKey: ["cashflow-summary"] });
      void qc.invalidateQueries({ queryKey: ["finance-accounts"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["intelligence-insights"] });
      void qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao registrar venda.");
    },
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest<Order>(`/sales/orders/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ["orders"] });
      const previousLists = qc.getQueriesData<Order[]>({ queryKey: ["orders"] });
      qc.setQueriesData<Order[]>({ queryKey: ["orders"] }, (old) =>
        old ? old.map((o) => (o.id === id ? { ...o, status } : o)) : old,
      );
      if (detailOrder && detailOrder.id === id) {
        setDetailOrder({ ...detailOrder, status });
      }
      return { previousLists };
    },
    onSuccess: (updated) => {
      setErrorMsg(null);
      qc.setQueriesData<Order[]>({ queryKey: ["orders"] }, (old) =>
        old ? old.map((o) => (o.id === updated.id ? updated : o)) : old,
      );
      if (detailOrder && detailOrder.id === updated.id) {
        setDetailOrder(updated);
      }
      void qc.invalidateQueries({ queryKey: ["order-history", updated.id] });
      void qc.invalidateQueries({ queryKey: ["recent-orders-dash"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["deliveries"] });
      void qc.invalidateQueries({ queryKey: ["routes-grouped"] });
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previousLists) {
        ctx.previousLists.forEach(([key, data]) => {
          qc.setQueryData(key, data);
        });
      }
      setErrorMsg(err instanceof Error ? err.message : "Não foi possível alterar o status.");
    },
  });

  const cancelOrder = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest<Order>(`/sales/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    onSuccess: (updated) => {
      setErrorMsg(null);
      qc.setQueriesData<Order[]>({ queryKey: ["orders"] }, (old) =>
        old ? old.map((o) => (o.id === updated.id ? updated : o)) : old,
      );
      if (detailOrder && detailOrder.id === updated.id) {
        setDetailOrder(updated);
      }
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["recent-orders-dash"] });
      void qc.invalidateQueries({ queryKey: ["order-history", updated.id] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["deliveries"] });
      void qc.invalidateQueries({ queryKey: ["routes-grouped"] });
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["finance-receivables"] });
      void qc.invalidateQueries({ queryKey: ["cashflow-summary"] });
      void qc.invalidateQueries({ queryKey: ["crm-customers"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Não foi possível cancelar o pedido.");
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    createOrder.mutate();
  };

  const handleRepeatOrder = (o: Order) => {
    setShowFullForm(true);
    setCustomerId(o.customer_id);
    setSaleType(o.sale_type);
    setChannel(o.channel);
    setDeliveryMode(o.delivery_mode);
    setPaymentCondition(o.payment_condition);
    setPaymentMethod(o.payment_method);
    setLines(
      o.items.map((it) => ({
        product_id: it.product_id,
        origin_type: it.origin_type,
        quantity: String(Number(it.quantity)),
      })),
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const activeFilterEntries = (Object.keys(filters) as (keyof OrderFilters)[])
    .filter((k) => filters[k].trim() !== "")
    .map((k) => ({ key: k, label: FILTER_LABELS[k], value: filters[k] }));

  const clearFilters = () => setFilters(INITIAL_FILTERS);

  const visibleKanbanOrders = useMemo(() => {
    if (showCancelledKanban || filters.status === "cancelado" || filters.payment_status === "cancelado") {
      return orders;
    }
    return orders.filter((o) => o.status !== "cancelado");
  }, [orders, showCancelledKanban, filters.status, filters.payment_status]);

  const cancelledOrders = useMemo(
    () => orders.filter((o) => o.status === "cancelado"),
    [orders],
  );

  const handleDropToColumn = (targetStatus: string) => {
    if (!dragOrderId || !canUpdate) return;
    const ord = orders.find((o) => o.id === dragOrderId);
    setDragOrderId(null);
    if (!ord || ord.status === targetStatus) return;
    if (ord.status === "cancelado") {
      setErrorMsg("Pedidos cancelados não podem retornar diretamente para o fluxo ativo.");
      return;
    }
    updateStatus.mutate({ id: ord.id, status: targetStatus });
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho de Ações + Barra de Filtros Frequentes + Alternância Kanban / Tabela */}
      <div className="rounded-2xl border border-[#E6E8F0] bg-white p-3.5 shadow-2xs dark:border-[#242942] dark:bg-[#131626]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-[#17182B] dark:text-white">
              Vendas e Pedidos
            </h2>
            <span className="rounded-full bg-[#ECECFF] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300">
              {orders.length} resultado(s)
            </span>
            {ordersLoading && <span className="text-[11px] text-[#667085]">Atualizando...</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Alternância Kanban | Tabela */}
            <div className="inline-flex rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] p-0.5 dark:border-[#242942] dark:bg-[#0B0D17]">
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  viewMode === "kanban"
                    ? "bg-white text-[#5B5CE6] shadow-2xs dark:bg-[#131626] dark:text-indigo-300"
                    : "text-[#667085] hover:text-[#17182B] dark:text-slate-400"
                }`}
              >
                <Kanban className="h-3.5 w-3.5" />
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  viewMode === "table"
                    ? "bg-white text-[#5B5CE6] shadow-2xs dark:bg-[#131626] dark:text-indigo-300"
                    : "text-[#667085] hover:text-[#17182B] dark:text-slate-400"
                }`}
              >
                <TableIcon className="h-3.5 w-3.5" />
                Tabela
              </button>
            </div>

            {canCreate && (
              <>
                <button
                  type="button"
                  onClick={openQuickSale}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#5B5CE6] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#494AD4]"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Venda rápida
                </button>
                <button
                  type="button"
                  onClick={() => setShowFullForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E6E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#17182B] transition hover:border-[#5B5CE6] hover:text-[#5B5CE6] dark:border-[#242942] dark:bg-[#1B1F34] dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Pedido completo
                  {showFullForm ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Barra compacta de busca + filtros frequentes + botão "Filtros" */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E6E8F0] pt-3 dark:border-[#242942]">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#667085]" />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Pesquisar por cliente ou nº do pedido..."
              className="w-full rounded-lg border border-[#E6E8F0] bg-[#F7F8FC] py-1.5 pl-8 pr-3 text-xs focus:border-[#5B5CE6] focus:outline-none dark:border-[#242942] dark:bg-[#0B0D17]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: "", label: "Todos pagtos" },
              { id: "pago", label: "Pagos" },
              { id: "pendente", label: "Pendentes" },
              { id: "atrasado", label: "Atrasados" },
              { id: "parcial", label: "Parciais" },
            ].map((chip) => (
              <button
                key={chip.id || "all"}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, payment_status: chip.id }))}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  filters.payment_status === chip.id
                    ? "bg-[#5B5CE6] text-white"
                    : "border border-[#E6E8F0] bg-white text-[#667085] hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#0B0D17] dark:text-slate-300"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCancelledKanban((s) => !s)}
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
              showCancelledKanban
                ? "border-slate-400 bg-slate-100 text-[#17182B] dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                : "border-[#E6E8F0] text-[#667085] hover:border-[#5B5CE6] dark:border-[#242942] dark:text-slate-400"
            }`}
          >
            Cancelados ({cancelledOrders.length})
          </button>

          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              filtersOpen || activeFilterEntries.length > 0
                ? "border-[#5B5CE6] bg-[#ECECFF] text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300"
                : "border-[#E6E8F0] bg-white text-[#17182B] hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626] dark:text-slate-200"
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            Filtros
            {activeFilterEntries.length > 0 && (
              <span className="rounded-full bg-[#5B5CE6] px-1.5 text-[10px] text-white">
                {activeFilterEntries.length}
              </span>
            )}
          </button>

          {activeFilterEntries.length > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-[11px] font-medium text-[#DC4F5D] hover:underline"
            >
              Limpar filtros
            </button>
          )}
        </div>

        {/* Painel Expansível de Filtros Avançados ("Gestão Micro") */}
        {filtersOpen && (
          <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-xl border border-[#E6E8F0] bg-[#F7F8FC] p-3 dark:border-[#242942] dark:bg-[#0B0D17] sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Data inicial
              </label>
              <input
                type="date"
                value={filters.start_date}
                onChange={(e) => setFilters((f) => ({ ...f, start_date: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Data final
              </label>
              <input
                type="date"
                value={filters.end_date}
                onChange={(e) => setFilters((f) => ({ ...f, end_date: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Nº do pedido
              </label>
              <input
                type="number"
                placeholder="Ex: 1004"
                value={filters.order_number}
                onChange={(e) => setFilters((f) => ({ ...f, order_number: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Cliente
              </label>
              <select
                value={filters.customer_id}
                onChange={(e) => setFilters((f) => ({ ...f, customer_id: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Todos</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Produto
              </label>
              <select
                value={filters.product_id}
                onChange={(e) => setFilters((f) => ({ ...f, product_id: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Todos</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Qtd mínima (un)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Ex: 10"
                value={filters.min_qty}
                onChange={(e) => setFilters((f) => ({ ...f, min_qty: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Status operacional
              </label>
              <select
                value={filters.status}
                onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Todos</option>
                {[...ALL_OPERATIONAL_STATUSES, "cancelado"].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Forma de pagamento
              </label>
              <select
                value={filters.payment_method}
                onChange={(e) => setFilters((f) => ({ ...f, payment_method: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Todas</option>
                <option value="pix">PIX</option>
                <option value="dinheiro">Dinheiro</option>
                <option value="cartao">Cartão</option>
                <option value="cartao_debito">Débito</option>
                <option value="cartao_credito">Crédito</option>
                <option value="boleto">Boleto</option>
                <option value="transferencia">Transferência</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Condição de pagto
              </label>
              <select
                value={filters.payment_condition}
                onChange={(e) => setFilters((f) => ({ ...f, payment_condition: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Todas</option>
                <option value="a_vista">À vista</option>
                <option value="a_prazo">A prazo</option>
                <option value="parcelado">Parcelado</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Tipo de venda
              </label>
              <select
                value={filters.sale_type}
                onChange={(e) => setFilters((f) => ({ ...f, sale_type: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Todos</option>
                <option value="varejo">Varejo</option>
                <option value="atacado">Atacado</option>
                <option value="distribuicao">Distribuição</option>
                <option value="evento">Evento</option>
                <option value="recorrente">Recorrente</option>
                <option value="encomenda">Sob Encomenda</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Origem do produto
              </label>
              <select
                value={filters.origin_type}
                onChange={(e) => setFilters((f) => ({ ...f, origin_type: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Todas</option>
                <option value="own_production">Produção própria</option>
                <option value="third_party">Revenda terceiros</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Retirada ou Entrega
              </label>
              <select
                value={filters.delivery_mode}
                onChange={(e) => setFilters((f) => ({ ...f, delivery_mode: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Ambos</option>
                <option value="delivery">Entrega</option>
                <option value="pickup">Retirada</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                Situação entrega
              </label>
              <select
                value={filters.delivery_state}
                onChange={(e) => setFilters((f) => ({ ...f, delivery_state: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs"
              >
                <option value="">Todas</option>
                <option value="pending">Entregas pendentes</option>
                <option value="done">Entregas concluídas</option>
              </select>
            </div>

            {users.length > 0 && (
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase text-[#667085]">
                  Responsável venda
                </label>
                <select
                  value={filters.created_by_user_id}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, created_by_user_id: e.target.value }))
                  }
                  className="w-full rounded-lg border px-2 py-1 text-xs"
                >
                  <option value="">Todos</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Chips de filtros ativos */}
        {activeFilterEntries.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {activeFilterEntries.map((item) => (
              <span
                key={item.key}
                className="inline-flex items-center gap-1 rounded-full border border-[#D9D9FA] bg-[#ECECFF] px-2.5 py-0.5 text-[10px] font-medium text-[#5B5CE6] dark:border-[#5B5CE6]/40 dark:bg-[#5B5CE6]/20 dark:text-indigo-200"
              >
                {item.label}: <strong>{item.value}</strong>
                <button
                  type="button"
                  onClick={() => setFilters((f) => ({ ...f, [item.key]: "" }))}
                  className="ml-0.5 hover:text-[#DC4F5D]"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-[#16A36A] dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-[#DC4F5D] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Formulário Completo (preservado e recolhível) */}
      {canCreate && showFullForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#E6E8F0] bg-white p-4 shadow-2xs dark:border-[#242942] dark:bg-[#131626]"
        >
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#17182B] dark:text-white">
                Registrar Novo Pedido Completo
              </h3>
              <p className="text-[11px] text-[#667085]">
                Atualiza automaticamente estoque, entrega e contas a receber/caixa.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowFullForm(false)}
              className="text-xs text-[#667085] hover:text-[#17182B]"
            >
              Recolher
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#667085]">Cliente *</label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs"
              >
                <option value="">Selecione um cliente...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#667085]">
                Modalidade
                <FieldHint text="Define a tabela de preço automática (Varejo, Atacado, Distribuição) e segmenta a rentabilidade por tipo de venda." />
              </label>
              <select
                value={saleType}
                onChange={(e) => setSaleType(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs"
              >
                <option value="varejo">Varejo</option>
                <option value="atacado">Atacado</option>
                <option value="distribuicao">Distribuição</option>
                <option value="evento">Evento</option>
                <option value="recorrente">Venda Recorrente</option>
                <option value="encomenda">Sob Encomenda</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#667085]">
                Canal / Entrega
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="rounded-xl border px-2 py-2 text-xs"
                >
                  <option value="balcao">Balcão</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="entrega_rota">Rota</option>
                </select>
                <select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value)}
                  className="rounded-xl border px-2 py-2 text-xs"
                >
                  <option value="delivery">Entrega</option>
                  <option value="pickup">Retirada</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#667085]">
                Pagamento
                <FieldHint text="À vista ou A prazo. Vendas a prazo geram Contas a Receber e não entram no saldo de caixa até o recebimento." />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={paymentCondition}
                  onChange={(e) => {
                    setPaymentCondition(e.target.value);
                    if (e.target.value === "a_prazo") setPaidNow(false);
                  }}
                  className="rounded-xl border px-2 py-2 text-xs"
                >
                  <option value="a_vista">À Vista</option>
                  <option value="a_prazo">A Prazo</option>
                  <option value="parcelado">Parcelado</option>
                </select>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="rounded-xl border px-2 py-2 text-xs"
                >
                  <option value="pix">Pix</option>
                  <option value="dinheiro">Dinheiro</option>
                  <option value="cartao_debito">Débito</option>
                  <option value="cartao_credito">Crédito</option>
                  <option value="boleto">Boleto</option>
                </select>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#667085]">Produtos</span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { product_id: "", origin_type: "own_production", quantity: "5" },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B5CE6]"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar item
              </button>
            </div>

            {lines.map((line, idx) => (
              <div key={idx} className="grid gap-2 sm:grid-cols-12">
                <select
                  required
                  value={line.product_id}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, product_id: e.target.value } : l)),
                    )
                  }
                  className="rounded-xl border px-3 py-2 text-xs sm:col-span-5"
                >
                  <option value="">Escolha o produto (5kg, 10kg...)</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatBRL(p.default_price)}
                    </option>
                  ))}
                </select>

                <select
                  value={line.origin_type}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, origin_type: e.target.value } : l)),
                    )
                  }
                  className="rounded-xl border px-3 py-2 text-xs sm:col-span-3"
                >
                  <option value="own_production">Produção Própria</option>
                  <option value="third_party">Revenda Terceiros</option>
                </select>

                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l)),
                    )
                  }
                  placeholder="Qtd"
                  className="rounded-xl border px-3 py-2 text-xs sm:col-span-3"
                />

                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex items-center justify-center rounded-xl border border-rose-200 text-[#DC4F5D] sm:col-span-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#E6E8F0] pt-4 dark:border-[#242942]">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={paidNow}
                  onChange={(e) => setPaidNow(e.target.checked)}
                />
                Já recebido no ato (lançar no caixa)
              </label>

              {paidNow && accounts.length > 0 && (
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs"
                >
                  <option value="">Conta padrão</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              )}

              {paymentCondition === "parcelado" && (
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={installments}
                  onChange={(e) => setInstallments(Number(e.target.value))}
                  className="w-20 rounded-lg border px-2 py-1 text-xs"
                />
              )}

              {hasPermission("inventory:allow_negative_override") && (
                <label className="flex items-center gap-1.5 text-[#667085]">
                  <input
                    type="checkbox"
                    checked={allowOverride}
                    onChange={(e) => setAllowOverride(e.target.checked)}
                  />
                  Exceção saldo negativo
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={createOrder.isPending}
              className="rounded-xl bg-[#5B5CE6] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#494AD4] disabled:opacity-50"
            >
              {createOrder.isPending ? "Salvando..." : "Confirmar Pedido"}
            </button>
          </div>
        </form>
      )}

      {/* Visualização KANBAN */}
      {viewMode === "kanban" && (
        <div className="space-y-3">
          <div className="overflow-x-auto pb-2">
            <div className="flex min-w-[1180px] gap-3">
              {KANBAN_COLUMNS.map((col) => {
                const colOrders = visibleKanbanOrders.filter((o) => o.status === col.key);
                const colSum = colOrders.reduce((acc, o) => acc + Number(o.total_amount), 0);
                return (
                  <div
                    key={col.key}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropToColumn(col.key)}
                    className={`flex min-h-[380px] w-64 shrink-0 flex-col rounded-xl border border-[#E6E8F0] border-t-4 ${col.accent} bg-[#F7F8FC]/85 p-2.5 dark:border-[#242942] dark:bg-[#0B0D17]/80`}
                  >
                    <div className="mb-2 flex items-center justify-between px-1">
                      <div>
                        <p className="text-xs font-semibold text-[#17182B] dark:text-white">
                          {col.label}
                        </p>
                        <p className="text-[10px] text-[#667085]">{formatBRL(colSum)}</p>
                      </div>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#17182B] shadow-2xs dark:bg-[#131626] dark:text-slate-200">
                        {colOrders.length}
                      </span>
                    </div>

                    <div className="flex-1 space-y-2 overflow-y-auto">
                      {colOrders.map((ord) => (
                        <div
                          key={ord.id}
                          draggable={canUpdate}
                          onDragStart={() => setDragOrderId(ord.id)}
                          onClick={() => setDetailOrder(ord)}
                          className="cursor-pointer rounded-xl border border-[#E6E8F0] bg-white p-2.5 shadow-2xs transition hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626]"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-[#5B5CE6] dark:text-indigo-300">
                              #{ord.order_number}
                            </span>
                            <PaymentStatusBadge status={ord.payment_status} />
                          </div>

                          <p className="mt-1 truncate text-xs font-semibold text-[#17182B] dark:text-white">
                            {ord.customer_name ?? "Cliente"}
                          </p>

                          <div className="mt-1.5 space-y-0.5 text-[10px] text-[#667085] dark:text-slate-400">
                            {ord.items.slice(0, 2).map((it) => (
                              <div key={it.id} className="truncate">
                                {formatNumber(it.quantity, 0)}x{" "}
                                {it.product_name ?? "Produto"} (
                                {it.origin_type === "third_party" ? "Revenda" : "Próprio"})
                              </div>
                            ))}
                            {ord.items.length > 2 && (
                              <div className="text-[#5B5CE6]">
                                +{ord.items.length - 2} item(ns)
                              </div>
                            )}
                          </div>

                          <div className="mt-2 flex items-center justify-between border-t border-[#E6E8F0] pt-1.5 text-[10px] dark:border-[#242942]">
                            <span className="font-bold text-[#17182B] dark:text-white">
                              {formatBRL(ord.total_amount)}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[#667085]">
                              <Truck className="h-3 w-3" />
                              {ord.delivery_mode === "pickup" ? "Retirada" : "Entrega"}
                            </span>
                          </div>

                          <div className="mt-1 flex items-center justify-between text-[9.5px] text-[#98A2B3]">
                            <span>{formatDateTimeBR(ord.created_at)}</span>
                            <span className="truncate max-w-20">
                              {ord.created_by_name ?? ""}
                            </span>
                          </div>
                        </div>
                      ))}

                      {colOrders.length === 0 && (
                        <div className="rounded-lg border border-dashed border-[#E6E8F0] py-6 text-center text-[10px] text-[#98A2B3] dark:border-[#242942]">
                          Arraste ou mova pedidos para cá
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {showCancelledKanban && cancelledOrders.length > 0 && (
            <div className="rounded-xl border border-[#E6E8F0] bg-white p-3.5 dark:border-[#242942] dark:bg-[#131626]">
              <h3 className="mb-2 text-xs font-semibold text-[#667085]">
                Pedidos cancelados ({cancelledOrders.length})
              </h3>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {cancelledOrders.map((ord) => (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => setDetailOrder(ord)}
                    className="rounded-xl border border-[#E6E8F0] bg-[#F7F8FC] p-2.5 text-left hover:border-[#5B5CE6] dark:border-[#242942] dark:bg-[#0B0D17]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">#{ord.order_number}</span>
                      <PaymentStatusBadge status="cancelado" />
                    </div>
                    <p className="mt-1 truncate text-xs font-medium">{ord.customer_name}</p>
                    <p className="mt-0.5 truncate text-[10px] text-[#DC4F5D]">
                      Motivo: {ord.cancel_reason ?? "—"}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Visualização TABELA */}
      {viewMode === "table" && (
        <div className="rounded-2xl border border-[#E6E8F0] bg-white p-4 shadow-2xs dark:border-[#242942] dark:bg-[#131626]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E6E8F0] text-[10px] uppercase text-[#667085] dark:border-[#242942]">
                <tr>
                  <th className="px-2.5 py-2">Pedido</th>
                  <th className="px-2.5 py-2">Cliente / Canal</th>
                  <th className="px-2.5 py-2">Itens / Origem</th>
                  <th className="px-2.5 py-2">Status operacional</th>
                  <th className="px-2.5 py-2">Status pagamento</th>
                  <th className="px-2.5 py-2">Total</th>
                  <th className="px-2.5 py-2 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8F0] dark:divide-[#242942]">
                {orders.map((ord) => {
                  const cust = customers.find((c) => c.id === ord.customer_id);
                  const waUrl = buildWhatsAppUrl(
                    cust?.whatsapp ?? cust?.phone,
                    `Olá ${cust?.name ?? ""}! Seu pedido #${ord.order_number} no valor de ${formatBRL(ord.total_amount)} está com status: ${ord.status}.`,
                  );
                  return (
                    <tr
                      key={ord.id}
                      onClick={() => setDetailOrder(ord)}
                      className="cursor-pointer hover:bg-[#F7F8FC] dark:hover:bg-slate-800/30"
                    >
                      <td className="px-2.5 py-2">
                        <p className="font-bold text-[#17182B] dark:text-white">
                          #{ord.order_number}
                        </p>
                        <p className="text-[10px] text-[#667085]">
                          {formatDateTimeBR(ord.created_at)}
                        </p>
                      </td>
                      <td className="px-2.5 py-2">
                        <p className="font-semibold text-[#17182B] dark:text-white">
                          {ord.customer_name}
                        </p>
                        <p className="text-[10px] text-[#667085]">
                          {ord.sale_type} • {ord.delivery_mode === "pickup" ? "Retirada" : "Entrega"}
                          {ord.created_by_name ? ` • ${ord.created_by_name}` : ""}
                        </p>
                      </td>
                      <td className="px-2.5 py-2 text-[11px] text-[#667085]">
                        {ord.items.map((it) => (
                          <div key={it.id}>
                            {formatNumber(it.quantity, 0)}x {it.product_name ?? "Produto"} (
                            {it.origin_type === "third_party" ? "Revenda" : "Próprio"})
                          </div>
                        ))}
                      </td>
                      <td className="px-2.5 py-2" onClick={(e) => e.stopPropagation()}>
                        {ord.status === "cancelado" ? (
                          <OperationalStatusBadge status="cancelado" />
                        ) : canUpdate ? (
                          <select
                            value={ord.status}
                            onChange={(e) =>
                              updateStatus.mutate({ id: ord.id, status: e.target.value })
                            }
                            className="rounded-lg border px-2 py-1 text-[11px] font-medium"
                          >
                            {ALL_OPERATIONAL_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <OperationalStatusBadge status={ord.status} />
                        )}
                      </td>
                      <td className="px-2.5 py-2">
                        <PaymentStatusBadge status={ord.payment_status} />
                      </td>
                      <td className="px-2.5 py-2 font-bold text-[#17182B] dark:text-white">
                        {formatBRL(ord.total_amount)}
                      </td>
                      <td
                        className="px-2.5 py-2 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {canCreate && (
                            <button
                              type="button"
                              title="Repetir pedido"
                              onClick={() => handleRepeatOrder(ord)}
                              className="rounded-lg bg-[#ECECFF] p-1.5 text-[#5B5CE6] hover:bg-[#dfe0ff] dark:bg-[#5B5CE6]/20 dark:text-indigo-300"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Enviar resumo no WhatsApp"
                              className="rounded-lg bg-emerald-50 p-1.5 text-[#16A36A] hover:bg-emerald-100 dark:bg-emerald-500/15"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {canCancel && ord.status !== "cancelado" && (
                            <button
                              type="button"
                              title="Cancelar venda"
                              onClick={() => {
                                const reason = window.prompt(
                                  "Informe a justificativa do cancelamento (mín. 3 caracteres):",
                                );
                                if (reason && reason.trim().length >= 3) {
                                  cancelOrder.mutate({ id: ord.id, reason: reason.trim() });
                                }
                              }}
                              className="rounded-lg bg-rose-50 p-1.5 text-[#DC4F5D] hover:bg-rose-100 dark:bg-rose-500/15"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-[#667085]">
                      Nenhum pedido encontrado para os filtros aplicados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal de Detalhes + Alteração Controlada + Histórico Auditável */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17182B]/45 p-3 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E6E8F0] bg-white p-5 shadow-2xl dark:border-[#242942] dark:bg-[#131626]">
            <div className="flex items-start justify-between border-b border-[#E6E8F0] pb-3 dark:border-[#242942]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[#17182B] dark:text-white">
                    Pedido #{detailOrder.order_number}
                  </h3>
                  <OperationalStatusBadge status={detailOrder.status} size="sm" />
                  <PaymentStatusBadge status={detailOrder.payment_status} size="sm" />
                </div>
                <p className="mt-1 text-xs text-[#667085]">
                  {detailOrder.customer_name} • {formatDateTimeBR(detailOrder.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="rounded-lg p-1 text-[#667085] hover:bg-[#F7F8FC] dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-xl border border-[#E6E8F0] bg-[#F7F8FC] p-3 dark:border-[#242942] dark:bg-[#0B0D17]">
                <span className="text-[10px] uppercase text-[#667085]">Total do pedido</span>
                <p className="mt-1 text-base font-bold text-[#17182B] dark:text-white">
                  {formatBRL(detailOrder.total_amount)}
                </p>
                <p className="text-[10px] text-[#667085]">
                  Pago: {formatBRL(detailOrder.paid_amount)} | Aberto:{" "}
                  {formatBRL(detailOrder.remaining_amount)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E6E8F0] bg-[#F7F8FC] p-3 dark:border-[#242942] dark:bg-[#0B0D17]">
                <span className="text-[10px] uppercase text-[#667085]">Modalidade & Pagamento</span>
                <p className="mt-1 font-semibold capitalize text-[#17182B] dark:text-white">
                  {detailOrder.sale_type} • {detailOrder.payment_method}
                </p>
                <p className="text-[10px] text-[#667085]">{detailOrder.payment_condition}</p>
              </div>
              <div className="rounded-xl border border-[#E6E8F0] bg-[#F7F8FC] p-3 dark:border-[#242942] dark:bg-[#0B0D17]">
                <span className="text-[10px] uppercase text-[#667085]">Logística & Responsável</span>
                <p className="mt-1 font-semibold text-[#17182B] dark:text-white">
                  {detailOrder.delivery_mode === "pickup" ? "Retirada na empresa" : "Entrega"}
                  {detailOrder.delivery_status ? ` (${detailOrder.delivery_status})` : ""}
                </p>
                <p className="inline-flex items-center gap-1 text-[10px] text-[#667085]">
                  <UserIcon className="h-3 w-3" /> {detailOrder.created_by_name ?? "Sistema"}
                </p>
              </div>
            </div>

            {detailOrder.notes && (
              <p className="mt-3 rounded-lg bg-[#ECECFF]/60 px-3 py-2 text-xs text-[#17182B] dark:bg-[#5B5CE6]/15 dark:text-slate-200">
                Obs: {detailOrder.notes}
              </p>
            )}

            <div className="mt-4">
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase text-[#667085]">Itens</h4>
              <div className="divide-y divide-[#E6E8F0] rounded-xl border border-[#E6E8F0] text-xs dark:divide-[#242942] dark:border-[#242942]">
                {detailOrder.items.map((it) => (
                  <div key={it.id} className="flex items-center justify-between px-3 py-2">
                    <span>
                      <strong>{formatNumber(it.quantity, 0)}x</strong>{" "}
                      {it.product_name ?? "Produto"} (
                      {it.origin_type === "third_party" ? "Revenda" : "Produção própria"})
                    </span>
                    <span className="font-semibold">{formatBRL(it.subtotal)}</span>
                  </div>
                ))}
              </div>
            </div>

            {canUpdate && detailOrder.status !== "cancelado" && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E8F0] p-3 dark:border-[#242942]">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-[#667085]">Alterar etapa:</span>
                  <select
                    value={detailOrder.status}
                    onChange={(e) =>
                      updateStatus.mutate({ id: detailOrder.id, status: e.target.value })
                    }
                    className="rounded-lg border px-2.5 py-1 text-xs font-medium"
                  >
                    {ALL_OPERATIONAL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                {canCancel && (
                  <button
                    type="button"
                    onClick={() => {
                      const reason = window.prompt(
                        "Justificativa obrigatória para cancelar este pedido:",
                      );
                      if (reason && reason.trim().length >= 3) {
                        cancelOrder.mutate({ id: detailOrder.id, reason: reason.trim() });
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-[#DC4F5D] hover:bg-rose-50 dark:border-rose-500/35 dark:hover:bg-rose-500/15"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancelar pedido
                  </button>
                )}
              </div>
            )}

            <div className="mt-4">
              <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase text-[#667085]">
                <Clock className="h-3.5 w-3.5" /> Histórico de alterações
              </h4>
              {orderHistory.length === 0 ? (
                <p className="text-xs text-[#98A2B3]">Nenhum evento registrado.</p>
              ) : (
                <div className="max-h-40 space-y-1.5 overflow-y-auto text-[11px]">
                  {orderHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between rounded-lg bg-[#F7F8FC] px-2.5 py-1.5 dark:bg-[#0B0D17]"
                    >
                      <span>
                        <strong className="text-[#5B5CE6]">{h.action}</strong>{" "}
                        {h.after_data && typeof h.after_data.status === "string"
                          ? `→ ${h.after_data.status}`
                          : ""}
                        {h.actor_email ? ` (${h.actor_email})` : ""}
                      </span>
                      <span className="text-[#667085]">{formatDateTimeBR(h.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
