import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw, MessageCircle, XCircle, Trash2 } from "lucide-react";

import { FieldHint } from "../../components/FieldHint";
import { apiRequest } from "../../lib/api";
import { buildWhatsAppUrl, formatBRL, formatDateTimeBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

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

interface OrderItem {
  id: string;
  product_id: string;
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
  sale_type: string;
  channel: string;
  delivery_mode: string;
  status: string;
  payment_condition: string;
  payment_method: string;
  total_amount: string;
  stock_state: string;
  cancel_reason: string | null;
  created_at: string;
  items: OrderItem[];
}

const ORDER_STATUSES = [
  "recebido",
  "aguardando_confirmacao",
  "confirmado",
  "em_preparacao",
  "pronto",
  "saiu_entrega",
  "entregue",
  "parcialmente_atendido",
  "reprogramado",
];

export function SalesPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canCreate = hasPermission("orders:create");
  const canUpdate = hasPermission("orders:update");
  const canCancel = hasPermission("orders:cancel");

  const [statusFilter, setStatusFilter] = useState("");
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

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", statusFilter],
    queryFn: () => {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      return apiRequest<Order[]>(`/sales/orders${qs}`);
    },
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
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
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
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });

  const cancelOrder = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest<Order>(`/sales/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    createOrder.mutate();
  };

  const handleRepeatOrder = (o: Order) => {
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

  return (
    <div className="space-y-4">
      {canCreate && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] shadow-xs"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">Registrar Nova Venda / Pedido</h2>
              <p className="text-xs text-slate-400 dark:text-slate-400">
                Atualiza automaticamente estoque, entrega e contas a receber/caixa.
              </p>
            </div>
          </div>

          {feedback && (
            <div className="mb-4 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700">
              {feedback}
            </div>
          )}
          {errorMsg && (
            <div className="mb-4 rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-semibold text-[#F43F5E]">
              {errorMsg}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400 dark:text-slate-400">Cliente *</label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs text-slate-700 dark:text-slate-100"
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
              <label className="mb-1 block text-xs font-semibold text-slate-400 dark:text-slate-400">
                Modalidade
                <FieldHint text="Define a tabela de preço automática (Varejo, Atacado, Distribuição) e segmenta a rentabilidade por tipo de venda." />
              </label>
              <select
                value={saleType}
                onChange={(e) => setSaleType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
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
              <label className="mb-1 block text-xs font-semibold text-slate-400 dark:text-slate-400">Canal / Entrega</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2 py-2 text-xs"
                >
                  <option value="balcao">Balcão</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="entrega_rota">Rota</option>
                </select>
                <select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2 py-2 text-xs"
                >
                  <option value="delivery">Entrega</option>
                  <option value="pickup">Retirada</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400 dark:text-slate-400">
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
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2 py-2 text-xs"
                >
                  <option value="a_vista">À Vista</option>
                  <option value="a_prazo">A Prazo</option>
                  <option value="parcelado">Parcelado</option>
                </select>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2 py-2 text-xs"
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

          {/* Itens do pedido */}
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-400 dark:text-slate-400">Produtos</span>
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
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs sm:col-span-5"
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
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs sm:col-span-3"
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
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs sm:col-span-3"
                />

                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex items-center justify-center rounded-xl border border-rose-200 text-[#F43F5E] sm:col-span-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#F2F4F7] pt-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-100">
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
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs"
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
                  className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs"
                />
              )}

              {hasPermission("inventory:allow_negative_override") && (
                <label className="flex items-center gap-1.5 text-slate-400 dark:text-slate-400">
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
              className="rounded-xl bg-[#5B5CE6] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
            >
              {createOrder.isPending ? "Salvando..." : "Confirmar Venda"}
            </button>
          </div>
        </form>
      )}

      {/* Lista de Pedidos */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">Pedidos e Vendas ({orders.length})</h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs"
          >
            <option value="">Todos os status</option>
            {[...ORDER_STATUSES, "cancelado"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-xs">
            <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-2.5 py-2">Pedido</th>
                <th className="px-2.5 py-2">Cliente</th>
                <th className="px-2.5 py-2">Itens / Origem</th>
                <th className="px-2.5 py-2">Status</th>
                <th className="px-2.5 py-2">Total</th>
                <th className="px-2.5 py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {orders.map((ord) => {
                const cust = customers.find((c) => c.id === ord.customer_id);
                const waUrl = buildWhatsAppUrl(
                  cust?.whatsapp ?? cust?.phone,
                  `Olá ${cust?.name ?? ""}! Seu pedido #${ord.order_number} no valor de ${formatBRL(ord.total_amount)} está com status: ${ord.status}.`,
                );
                return (
                  <tr key={ord.id}>
                    <td className="px-2.5 py-2">
                      <p className="font-bold text-slate-700 dark:text-slate-100">#{ord.order_number}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-400">{formatDateTimeBR(ord.created_at)}</p>
                    </td>
                    <td className="px-2.5 py-2">
                      <p className="font-semibold text-slate-700 dark:text-slate-100">{ord.customer_name}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-400">
                        {ord.sale_type} • {ord.delivery_mode === "pickup" ? "Retirada" : "Entrega"}
                      </p>
                    </td>
                    <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">
                      {ord.items.map((it) => (
                        <div key={it.id}>
                          {formatNumber(it.quantity)}x ({it.origin_type === "third_party" ? "Revenda" : "Próprio"})
                        </div>
                      ))}
                    </td>
                    <td className="px-2.5 py-2">
                      {ord.status === "cancelado" ? (
                        <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-[#F43F5E]">
                          cancelado
                        </span>
                      ) : canUpdate ? (
                        <select
                          value={ord.status}
                          onChange={(e) =>
                            updateStatus.mutate({ id: ord.id, status: e.target.value })
                          }
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-100"
                        >
                          {ORDER_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>{ord.status}</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2 font-bold text-slate-700 dark:text-slate-100">
                      {formatBRL(ord.total_amount)}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canCreate && (
                          <button
                            type="button"
                            title="Repetir pedido"
                            onClick={() => handleRepeatOrder(ord)}
                            className="rounded-lg bg-slate-50 p-1.5 text-[#5B5CE6] hover:bg-blue-50"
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
                            className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {canCancel && ord.status !== "cancelado" && (
                          <button
                            type="button"
                            title="Cancelar venda"
                            onClick={() => {
                              const reason = window.prompt("Informe a justificativa do cancelamento:");
                              if (reason && reason.trim().length >= 3) {
                                cancelOrder.mutate({ id: ord.id, reason: reason.trim() });
                              }
                            }}
                            className="rounded-lg bg-rose-50 p-1.5 text-[#F43F5E] hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
