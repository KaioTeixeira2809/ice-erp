import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Plus, Trash2, UserPlus, X, Zap } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { formatBRL } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";
import { useQuickSale } from "./QuickSaleContext";

interface Product {
  id: string;
  sku: string;
  name: string;
  default_price: string;
}

interface Customer {
  id: string;
  name: string;
  address: string | null;
}

interface Account {
  id: string;
  name: string;
}

interface CreatedOrderOut {
  id: string;
  order_number: number;
  total_amount: string;
  payment_status: string;
}

interface QuickLine {
  product_id: string;
  origin_type: string;
  quantity: string;
  unit_price: string;
}

export function QuickSaleModal() {
  const { user, hasPermission } = useAuth();
  const { open, closeQuickSale } = useQuickSale();
  const qc = useQueryClient();

  const [customerMode, setCustomerMode] = useState<"registered" | "walkin">("registered");
  const [customerId, setCustomerId] = useState("");
  const [walkinName, setWalkinName] = useState("");
  const [walkinPhone, setWalkinPhone] = useState("");

  const [deliveryMode, setDeliveryMode] = useState<"pickup" | "delivery">("pickup");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [paymentCondition, setPaymentCondition] = useState("a_vista");
  const [paymentMethod, setPaymentMethod] = useState("pix");
  const [paidNow, setPaidNow] = useState(true);
  const [dueDate, setDueDate] = useState("");
  const [accountId, setAccountId] = useState("");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<QuickLine[]>([
    { product_id: "", origin_type: "own_production", quantity: "1", unit_price: "0" },
  ]);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderOut | null>(null);

  const canCreate = hasPermission("orders:create");

  const { data: customers = [] } = useQuery({
    queryKey: ["crm-customers"],
    queryFn: () => apiRequest<Customer[]>("/crm/customers"),
    enabled: open && canCreate,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["catalog-products-ice"],
    queryFn: () => apiRequest<Product[]>("/catalog/products?item_type=finished_ice"),
    enabled: open && canCreate,
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ["finance-accounts"],
    queryFn: () => apiRequest<Account[]>("/finance/accounts"),
    enabled: open && hasPermission("finance:read"),
  });

  // Inicializa linha padrão e pagamento ao abrir
  useEffect(() => {
    if (!open) return;
    if (products.length > 0 && lines.length === 1 && !lines[0].product_id) {
      setLines([
        {
          product_id: products[0].id,
          origin_type: "own_production",
          quantity: "1",
          unit_price: products[0].default_price,
        },
      ]);
    }
    if (!customerId && customers.length > 0) {
      setCustomerId(customers[0].id);
    }
    if (!accountId && accounts.length > 0) {
      setAccountId(accounts[0].id);
    }
  }, [open, products, customers, accounts, customerId, accountId, lines]);

  const resetForm = () => {
    setCreatedOrder(null);
    setErrorMsg(null);
    setWalkinName("");
    setWalkinPhone("");
    setDiscountAmount("0");
    setNotes("");
    setDeliveryAddress("");
    setPaymentCondition("a_vista");
    setPaymentMethod("pix");
    setPaidNow(true);
    setDueDate("");
    setLines(
      products.length > 0
        ? [
            {
              product_id: products[0].id,
              origin_type: "own_production",
              quantity: "1",
              unit_price: products[0].default_price,
            },
          ]
        : [{ product_id: "", origin_type: "own_production", quantity: "1", unit_price: "0" }],
    );
  };

  const handleProductChange = (idx: number, prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? { ...l, product_id: prodId, unit_price: prod ? prod.default_price : l.unit_price }
          : l,
      ),
    );
  };

  const subtotal = useMemo(
    () =>
      lines.reduce((acc, l) => {
        const q = Number(l.quantity) || 0;
        const p = Number(l.unit_price) || 0;
        return acc + q * p;
      }, 0),
    [lines],
  );

  const discountVal = Math.max(0, Number(discountAmount) || 0);
  const finalTotal = Math.max(0, subtotal - discountVal);

  const submitQuickSale = useMutation({
    mutationFn: async () => {
      let resolvedCustomerId = customerId;
      if (customerMode === "walkin") {
        const label = walkinName.trim() || "Consumidor Avulso";
        const existing = customers.find((c) => c.name.toLowerCase() === label.toLowerCase());
        if (existing) {
          resolvedCustomerId = existing.id;
        } else {
          const createdCust = await apiRequest<Customer>("/crm/customers", {
            method: "POST",
            body: JSON.stringify({
              name: label,
              customer_type: "consumidor_final",
              phone: walkinPhone.trim() || undefined,
              address: deliveryAddress.trim() || undefined,
            }),
          });
          resolvedCustomerId = createdCust.id;
        }
      }

      if (!resolvedCustomerId) {
        throw new Error("Selecione um cliente ou informe o nome do cliente avulso.");
      }

      const validItems = lines
        .filter((l) => l.product_id && Number(l.quantity) > 0)
        .map((l) => ({
          product_id: l.product_id,
          origin_type: l.origin_type,
          quantity: l.quantity,
          unit_price: Number(l.unit_price) > 0 ? l.unit_price : undefined,
        }));

      if (validItems.length === 0) {
        throw new Error("Adicione pelo menos um produto com quantidade válida.");
      }

      return apiRequest<CreatedOrderOut>("/sales/orders", {
        method: "POST",
        idempotent: true,
        body: JSON.stringify({
          customer_id: resolvedCustomerId,
          sale_type: "varejo",
          channel: "balcao",
          delivery_mode: deliveryMode,
          delivery_address:
            deliveryMode === "delivery" && deliveryAddress.trim() ? deliveryAddress.trim() : undefined,
          payment_condition: paymentCondition,
          payment_method: paymentMethod,
          paid_now: paymentCondition === "a_vista" ? paidNow : false,
          due_date: paymentCondition !== "a_vista" && dueDate ? dueDate : undefined,
          financial_account_id:
            paymentCondition === "a_vista" && paidNow && accountId ? accountId : undefined,
          discount_amount: discountVal.toFixed(2),
          notes: notes.trim() || undefined,
          allow_negative_override: true,
          items: validItems,
        }),
      });
    },
    onSuccess: (created) => {
      setErrorMsg(null);
      setCreatedOrder(created);
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["recent-orders-dash"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
      void qc.invalidateQueries({ queryKey: ["crm-customers"] });
      void qc.invalidateQueries({ queryKey: ["finance-receivables"] });
      void qc.invalidateQueries({ queryKey: ["cashflow-summary"] });
      void qc.invalidateQueries({ queryKey: ["finance-accounts"] });
      void qc.invalidateQueries({ queryKey: ["deliveries"] });
      void qc.invalidateQueries({ queryKey: ["routes-grouped"] });
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["intelligence-insights"] });
      void qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao registrar venda rápida.");
    },
  });

  if (!open || !canCreate) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    submitQuickSale.mutate();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17182B]/45 p-3 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E6E8F0] bg-white p-5 shadow-2xl dark:border-[#242942] dark:bg-[#131626]">
        <div className="flex items-center justify-between border-b border-[#E6E8F0] pb-3 dark:border-[#242942]">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECECFF] text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300">
              <Zap className="h-4 w-4" strokeWidth={1.8} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#17182B] dark:text-white">
                Venda rápida Vylire
              </h2>
              <p className="text-[11px] text-[#667085] dark:text-slate-400">
                Responsável: {user?.full_name} — Atualiza vendas, estoque e financeiro automaticamente.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              closeQuickSale();
            }}
            className="rounded-lg p-1.5 text-[#667085] transition hover:bg-[#F7F8FC] dark:hover:bg-slate-800"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdOrder ? (
          <div className="my-4 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <CheckCircle2 className="mx-auto h-8 w-8 text-[#16A36A]" strokeWidth={1.7} />
            <div>
              <p className="text-sm font-semibold text-[#17182B] dark:text-white">
                Venda #{createdOrder.order_number} registrada com sucesso!
              </p>
              <p className="mt-1 text-xs text-[#667085] dark:text-slate-300">
                Total: <strong className="text-[#16A36A]">{formatBRL(createdOrder.total_amount)}</strong> — Situação financeira:{" "}
                <strong className="uppercase">{createdOrder.payment_status}</strong>
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5B5CE6] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#4B4CD4]"
              >
                <Plus className="h-3.5 w-3.5" />
                Lançar outra venda
              </button>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  closeQuickSale();
                }}
                className="rounded-lg border border-[#E6E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#17182B] transition hover:bg-[#F7F8FC] dark:border-[#242942] dark:bg-[#1B1F34] dark:text-slate-200"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {errorMsg && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-[#DC4F5D] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* Cliente */}
            <div className="rounded-xl border border-[#E6E8F0] bg-[#F7F8FC]/70 p-3 dark:border-[#242942] dark:bg-[#0B0D17]/50">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#667085] dark:text-slate-400">
                  1. Cliente
                </span>
                <div className="inline-flex rounded-lg border border-[#E6E8F0] bg-white p-0.5 text-[11px] dark:border-[#242942] dark:bg-[#131626]">
                  <button
                    type="button"
                    onClick={() => setCustomerMode("registered")}
                    className={`rounded-md px-2 py-0.5 font-medium transition ${
                      customerMode === "registered"
                        ? "bg-[#5B5CE6] text-white"
                        : "text-[#667085] dark:text-slate-400"
                    }`}
                  >
                    Cadastrado
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerMode("walkin")}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                      customerMode === "walkin"
                        ? "bg-[#5B5CE6] text-white"
                        : "text-[#667085] dark:text-slate-400"
                    }`}
                  >
                    <UserPlus className="h-3 w-3" />
                    Avulso
                  </button>
                </div>
              </div>

              {customerMode === "registered" ? (
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  required
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:border-[#5B5CE6] focus:outline-none"
                >
                  <option value="">Selecione um cliente...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={walkinName}
                    onChange={(e) => setWalkinName(e.target.value)}
                    placeholder="Nome (ex: Consumidor Avulso)"
                    className="rounded-lg border px-2.5 py-1.5 text-xs focus:border-[#5B5CE6] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={walkinPhone}
                    onChange={(e) => setWalkinPhone(e.target.value)}
                    placeholder="Telefone / WhatsApp (opcional)"
                    className="rounded-lg border px-2.5 py-1.5 text-xs focus:border-[#5B5CE6] focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Produtos */}
            <div className="rounded-xl border border-[#E6E8F0] p-3 dark:border-[#242942]">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#667085] dark:text-slate-400">
                  2. Produtos e quantidades
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      {
                        product_id: products[0]?.id ?? "",
                        origin_type: "own_production",
                        quantity: "1",
                        unit_price: products[0]?.default_price ?? "0",
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-[#ECECFF] px-2 py-0.5 text-[11px] font-medium text-[#5B5CE6] transition hover:bg-[#dfe0ff] dark:bg-[#5B5CE6]/20 dark:text-indigo-300"
                >
                  <Plus className="h-3 w-3" />
                  Adicionar item
                </button>
              </div>

              <div className="space-y-2">
                {lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-1.5">
                    <select
                      value={line.product_id}
                      onChange={(e) => handleProductChange(idx, e.target.value)}
                      required
                      className="col-span-5 rounded-lg border px-2 py-1.5 text-xs focus:border-[#5B5CE6] focus:outline-none"
                    >
                      <option value="">Produto...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={line.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l)),
                        )
                      }
                      title="Quantidade"
                      placeholder="Qtd"
                      className="col-span-2 rounded-lg border px-2 py-1.5 text-xs focus:border-[#5B5CE6] focus:outline-none"
                    />

                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unit_price}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, unit_price: e.target.value } : l,
                          ),
                        )
                      }
                      title="Valor unitário (R$)"
                      placeholder="Unit."
                      className="col-span-2 rounded-lg border px-2 py-1.5 text-xs focus:border-[#5B5CE6] focus:outline-none"
                    />

                    <select
                      value={line.origin_type}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, origin_type: e.target.value } : l,
                          ),
                        )
                      }
                      title="Origem do estoque"
                      className="col-span-2 rounded-lg border px-1.5 py-1.5 text-[11px] focus:border-[#5B5CE6] focus:outline-none"
                    >
                      <option value="own_production">Próprio</option>
                      <option value="third_party">Revenda</option>
                    </select>

                    <button
                      type="button"
                      disabled={lines.length === 1}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center text-[#667085] hover:text-[#DC4F5D] disabled:opacity-30"
                      title="Remover item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Pagamento & Entrega */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#667085] dark:text-slate-400">
                  Condição
                </label>
                <select
                  value={paymentCondition}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPaymentCondition(val);
                    if (val !== "a_vista") setPaidNow(false);
                  }}
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                >
                  <option value="a_vista">À vista</option>
                  <option value="a_prazo">A prazo</option>
                  <option value="parcelado">Parcelado</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#667085] dark:text-slate-400">
                  Forma de pagamento
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                >
                  <option value="pix">PIX</option>
                  <option value="dinheiro">Dinheiro</option>
                  <option value="cartao">Cartão</option>
                  <option value="boleto">Boleto</option>
                  <option value="transferencia">Transferência</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#667085] dark:text-slate-400">
                  Atendimento
                </label>
                <select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value as "pickup" | "delivery")}
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                >
                  <option value="pickup">Retirada na empresa</option>
                  <option value="delivery">Entrega</option>
                </select>
              </div>
            </div>

            {deliveryMode === "delivery" && (
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Endereço de entrega (se diferente do cadastro do cliente)"
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
              />
            )}

            <div className="grid gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#667085] dark:text-slate-400">
                  Desconto (R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                />
              </div>

              {paymentCondition === "a_vista" ? (
                <>
                  <div className="flex items-end pb-1">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#17182B] dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={paidNow}
                        onChange={(e) => setPaidNow(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#5B5CE6]"
                      />
                      Recebido na hora
                    </label>
                  </div>
                  {paidNow && accounts.length > 0 && (
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#667085] dark:text-slate-400">
                        Conta destino
                      </label>
                      <select
                        value={accountId}
                        onChange={(e) => setAccountId(e.target.value)}
                        className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              ) : (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-[#667085] dark:text-slate-400">
                    Vencimento (a prazo)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observação opcional (ex: entregar após 14h)"
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
            />

            {/* Resumo antes da confirmação */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D9D9FA] bg-[#ECECFF]/65 px-3.5 py-2.5 dark:border-[#5B5CE6]/30 dark:bg-[#5B5CE6]/10">
              <div className="text-xs text-[#17182B] dark:text-slate-200">
                <span>Subtotal: {formatBRL(subtotal)}</span>
                {discountVal > 0 && (
                  <span className="ml-2 text-[#DC4F5D]">(-{formatBRL(discountVal)})</span>
                )}
              </div>
              <div className="text-sm font-bold text-[#5B5CE6] dark:text-indigo-300">
                Total: {formatBRL(finalTotal)}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeQuickSale}
                className="rounded-lg border border-[#E6E8F0] px-3.5 py-1.5 text-xs font-medium text-[#667085] transition hover:bg-[#F7F8FC] dark:border-[#242942] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitQuickSale.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5B5CE6] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#494AD4] disabled:opacity-60"
              >
                <Zap className="h-3.5 w-3.5" />
                {submitQuickSale.isPending ? "Registrando..." : "Confirmar venda"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
