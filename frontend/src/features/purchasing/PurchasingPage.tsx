import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, ShoppingBag, Truck } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { formatBRL, formatDateBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  lead_time_days: number;
  supplied_products_desc: string | null;
}

interface Product {
  id: string;
  name: string;
  item_type: string;
}

interface Purchase {
  id: string;
  purchase_number: number;
  supplier_id: string;
  status: string;
  order_date: string;
  freight_amount: string;
  total_amount: string;
  items: { id: string; product_id: string; quantity: string; unit_cost: string; origin_type: string }[];
}

export function PurchasingPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canManage = hasPermission("purchasing:manage");

  const [supName, setSupName] = useState("");
  const [supLead, setSupLead] = useState("2");
  const [supDesc, setSupDesc] = useState("");

  const [supplierId, setSupplierId] = useState("");
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("50");
  const [unitCost, setUnitCost] = useState("3.50");
  const [freight, setFreight] = useState("0.00");
  const [receiveNow, setReceiveNow] = useState(true);

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => apiRequest<Supplier[]>("/purchasing/suppliers"),
  });

  const { data: products = [] } = useQuery({
    queryKey: ["catalog-products"],
    queryFn: () => apiRequest<Product[]>("/catalog/products"),
  });

  const { data: purchases = [] } = useQuery({
    queryKey: ["purchases"],
    queryFn: () => apiRequest<Purchase[]>("/purchasing/purchases"),
  });

  const createSupplier = useMutation({
    mutationFn: () =>
      apiRequest("/purchasing/suppliers", {
        method: "POST",
        body: JSON.stringify({
          name: supName,
          lead_time_days: Number(supLead),
          supplied_products_desc: supDesc || null,
        }),
      }),
    onSuccess: () => {
      setSupName("");
      setSupDesc("");
      void qc.invalidateQueries({ queryKey: ["suppliers"] });
    },
  });

  const createPurchase = useMutation({
    mutationFn: () =>
      apiRequest("/purchasing/purchases", {
        method: "POST",
        body: JSON.stringify({
          supplier_id: supplierId,
          freight_amount: freight,
          receive_immediately: receiveNow,
          items: [{ product_id: productId, quantity: qty, unit_cost: unitCost }],
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["purchases"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["finance-payables"] });
      void qc.invalidateQueries({ queryKey: ["cashflow-summary"] });
      void qc.invalidateQueries({ queryKey: ["profitability"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
    },
  });

  const receivePurchase = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/purchasing/purchases/${id}/receive`, { method: "POST" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["purchases"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["finance-payables"] });
      void qc.invalidateQueries({ queryKey: ["cashflow-summary"] });
      void qc.invalidateQueries({ queryKey: ["profitability"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {hasPermission("suppliers:manage") && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              createSupplier.mutate();
            }}
            className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
              <Truck className="h-4 w-4 text-[#5B5CE6]" />
              Novo Fornecedor
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Nome do fornecedor"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="number"
                min="0"
                placeholder="Prazo entrega (dias)"
                value={supLead}
                onChange={(e) => setSupLead(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
            </div>
            <input
              placeholder="Produtos fornecidos (gelo revenda, embalagens...)"
              value={supDesc}
              onChange={(e) => setSupDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-[11px] font-medium text-white"
            >
              Cadastrar Fornecedor
            </button>
          </form>
        )}

        {canManage && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              createPurchase.mutate();
            }}
            className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
              <ShoppingBag className="h-4 w-4 text-[#10B981]" />
              Registrar Compra (Revenda / Insumos)
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              >
                <option value="">Fornecedor...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.lead_time_days}d)
                  </option>
                ))}
              </select>
              <select
                required
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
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
                step="1"
                min="1"
                placeholder="Quantidade"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  placeholder="Custo unit."
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Frete"
                  value={freight}
                  onChange={(e) => setFreight(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-100">
                <input
                  type="checkbox"
                  checked={receiveNow}
                  onChange={(e) => setReceiveNow(e.target.checked)}
                />
                Já recebido (entrar no estoque e gerar Conta a Pagar)
              </label>
              <button
                type="submit"
                className="rounded-xl bg-[#10B981] px-3 py-1.5 text-[11px] font-medium text-white"
              >
                Lançar Compra
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Histórico de Compras */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">Compras Realizadas ({purchases.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-xs">
            <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-2.5 py-2">Compra</th>
                <th className="px-2.5 py-2">Fornecedor</th>
                <th className="px-2.5 py-2">Data</th>
                <th className="px-2.5 py-2">Itens</th>
                <th className="px-2.5 py-2">Total</th>
                <th className="px-2.5 py-2">Status</th>
                <th className="px-2.5 py-2 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {purchases.map((pur) => {
                const sup = suppliers.find((s) => s.id === pur.supplier_id);
                return (
                  <tr key={pur.id}>
                    <td className="px-2.5 py-2 font-bold text-slate-700 dark:text-slate-100">#{pur.purchase_number}</td>
                    <td className="px-2.5 py-2">{sup?.name ?? "—"}</td>
                    <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">{formatDateBR(pur.order_date)}</td>
                    <td className="px-2.5 py-2 text-xs">
                      {pur.items.map((it) => (
                        <span key={it.id} className="mr-2">
                          {formatNumber(it.quantity)}x ({it.origin_type === "third_party" ? "Revenda" : "Insumo"})
                        </span>
                      ))}
                    </td>
                    <td className="px-2.5 py-2 font-bold text-slate-700 dark:text-slate-100">{formatBRL(pur.total_amount)}</td>
                    <td className="px-2.5 py-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          pur.status === "recebido"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                        }`}
                      >
                        {pur.status}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      {canManage && pur.status !== "recebido" && (
                        <button
                          type="button"
                          onClick={() => receivePurchase.mutate(pur.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#ECECFF] px-2.5 py-1 text-xs font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          Receber
                        </button>
                      )}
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
