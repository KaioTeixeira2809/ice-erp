import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, MessageCircle, Tag, UserPlus } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { buildWhatsAppUrl, formatBRL, formatDateBR } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface CustomerSummary {
  id: string;
  name: string;
  document_number: string | null;
  customer_type: string;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  default_payment_condition: string;
  is_active: boolean;
  orders_count: number;
  total_spent: string;
  avg_ticket: string;
  last_purchase_at: string | null;
  pending_receivable: string;
  overdue_receivable: string;
  alert_flag: string | null;
}

interface Product {
  id: string;
  name: string;
}

export function CustomersPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canManage = hasPermission("customers:manage");

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [name, setName] = useState("");
  const [customerType, setCustomerType] = useState("mercado_mercearia");
  const [whatsapp, setWhatsapp] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("");

  // Preço negociado
  const [priceCustomerId, setPriceCustomerId] = useState("");
  const [priceProductId, setPriceProductId] = useState("");
  const [customUnitPrice, setCustomUnitPrice] = useState("");

  const { data: customers = [] } = useQuery({
    queryKey: ["crm-customers", search, typeFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search) p.set("search", search);
      if (typeFilter) p.set("customer_type", typeFilter);
      const qs = p.toString() ? `?${p.toString()}` : "";
      return apiRequest<CustomerSummary[]>(`/crm/customers${qs}`);
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ["catalog-products-ice"],
    queryFn: () => apiRequest<Product[]>("/catalog/products?item_type=finished_ice"),
  });

  const createCustomer = useMutation({
    mutationFn: () =>
      apiRequest("/crm/customers", {
        method: "POST",
        body: JSON.stringify({
          name,
          customer_type: customerType,
          whatsapp: whatsapp || null,
          address: address || null,
          neighborhood: neighborhood || null,
        }),
      }),
    onSuccess: () => {
      setName("");
      setWhatsapp("");
      setAddress("");
      setNeighborhood("");
      void qc.invalidateQueries({ queryKey: ["crm-customers"] });
    },
  });

  const saveCustomPrice = useMutation({
    mutationFn: () =>
      apiRequest("/catalog/custom-prices", {
        method: "POST",
        body: JSON.stringify({
          customer_id: priceCustomerId,
          product_id: priceProductId,
          sale_type: "all",
          unit_price: customUnitPrice,
        }),
      }),
    onSuccess: () => {
      setCustomUnitPrice("");
      window.alert("Preço específico salvo para o cliente!");
    },
  });

  const enablePortal = useMutation({
    mutationFn: ({ customerId, email, password }: { customerId: string; email: string; password: string }) =>
      apiRequest(`/portal/admin/enable-customer/${customerId}`, {
        method: "POST",
        body: JSON.stringify({ email, password }),
      }),
    onSuccess: () => {
      window.alert("Acesso ao Portal Externo (/portal) habilitado para este cliente!");
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createCustomer.mutate();
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {canManage && (
          <form
            onSubmit={handleSubmit}
            className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
              <UserPlus className="h-4 w-4 text-[#5B5CE6]" />
              Cadastrar Novo Cliente
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Nome ou Razão Social *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <select
                value={customerType}
                onChange={(e) => setCustomerType(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              >
                <option value="consumidor_final">Consumidor Final</option>
                <option value="mercado_mercearia">Mercado / Mercearia</option>
                <option value="bar_restaurante">Bar / Restaurante</option>
                <option value="distribuidor">Distribuidor</option>
                <option value="evento">Eventos / Festas</option>
                <option value="outros">Outros</option>
              </select>
              <input
                placeholder="WhatsApp (DDD + número)"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <input
                placeholder="Bairro / Região"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
            </div>
            <input
              placeholder="Endereço completo de entrega"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={createCustomer.isPending}
              className="rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-xs font-medium text-white"
            >
              {createCustomer.isPending ? "Salvando..." : "Salvar Cliente"}
            </button>
          </form>
        )}

        {hasPermission("products:manage") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveCustomPrice.mutate();
            }}
            className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
              <Tag className="h-4 w-4 text-[#10B981]" />
              Preço Negociado por Cliente
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-400">
              Aplicado automaticamente nas vendas futuras para este cliente.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                required
                value={priceCustomerId}
                onChange={(e) => setPriceCustomerId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              >
                <option value="">Cliente...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={priceProductId}
                onChange={(e) => setPriceProductId(e.target.value)}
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
                step="0.01"
                min="0.01"
                required
                placeholder="Preço (R$)"
                value={customUnitPrice}
                onChange={(e) => setCustomUnitPrice(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={saveCustomPrice.isPending}
              className="rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-medium text-white"
            >
              Definir Preço Especial
            </button>
          </form>
        )}
      </div>

      {/* Tabela CRM */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">Carteira de Clientes ({customers.length})</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              placeholder="Buscar nome ou bairro..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs"
            />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs"
            >
              <option value="">Todos os perfis</option>
              <option value="consumidor_final">Consumidor Final</option>
              <option value="mercado_mercearia">Mercado / Mercearia</option>
              <option value="bar_restaurante">Bar / Restaurante</option>
              <option value="distribuidor">Distribuidor</option>
              <option value="evento">Eventos</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-xs">
            <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-2.5 py-2">Cliente</th>
                <th className="px-2.5 py-2">Perfil / Região</th>
                <th className="px-2.5 py-2">Compras</th>
                <th className="px-2.5 py-2">Total / Ticket</th>
                <th className="px-2.5 py-2">Pendência / Alerta</th>
                <th className="px-2.5 py-2 text-right">Contato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {customers.map((c) => {
                const waUrl = buildWhatsAppUrl(
                  c.whatsapp ?? c.phone,
                  `Olá ${c.name}, tudo bem? Passando para saber se precisa de reposição de gelo hoje!`,
                );
                return (
                  <tr key={c.id}>
                    <td className="px-2.5 py-2">
                      <p className="font-bold text-slate-700 dark:text-slate-100">{c.name}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-400">{c.address ?? "Sem endereço"}</p>
                    </td>
                    <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">
                      <p>{c.customer_type}</p>
                      <p>{c.neighborhood ?? "—"}</p>
                    </td>
                    <td className="px-2.5 py-2 text-xs">
                      <p className="font-semibold text-slate-700 dark:text-slate-100">{c.orders_count} pedido(s)</p>
                      <p className="text-slate-400 dark:text-slate-400">Última: {formatDateBR(c.last_purchase_at)}</p>
                    </td>
                    <td className="px-2.5 py-2 text-xs">
                      <p className="font-bold text-slate-700 dark:text-slate-100">{formatBRL(c.total_spent)}</p>
                      <p className="text-slate-400 dark:text-slate-400">Ticket: {formatBRL(c.avg_ticket)}</p>
                    </td>
                    <td className="px-2.5 py-2 text-xs">
                      {Number(c.pending_receivable) > 0 && (
                        <p className="font-semibold text-slate-700 dark:text-slate-100">
                          Aberto: {formatBRL(c.pending_receivable)}
                        </p>
                      )}
                      {c.alert_flag === "inadimplente" && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-[#DC4F5D] dark:bg-rose-500/15 dark:text-rose-300">
                          Título Vencido
                        </span>
                      )}
                      {c.alert_flag === "risco_churn" && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                          Oportunidade Recompra
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canManage && (
                          <button
                            type="button"
                            title="Habilitar acesso ao Portal B2B/B2C"
                            onClick={() => {
                              const email = window.prompt("E-mail de acesso do cliente ao portal:");
                              if (!email) return;
                              const password = window.prompt("Senha inicial (mín. 8 caracteres):");
                              if (password && password.length >= 8) {
                                enablePortal.mutate({ customerId: c.id, email, password });
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#E7EDFF] px-2 py-1 text-[11px] font-semibold text-[#5B5CE6] dark:bg-sky-950 dark:text-sky-400"
                          >
                            <KeyRound className="h-3 w-3" />
                            Portal
                          </button>
                        )}
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          >
                            <MessageCircle className="h-3 w-3" />
                            WhatsApp
                          </a>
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
