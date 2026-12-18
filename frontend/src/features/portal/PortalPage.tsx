import { useState, type FormEvent } from "react";
import { ArrowLeft, Moon, ShoppingCart, Sun } from "lucide-react";
import { Link } from "react-router-dom";

import { VylireLogo } from "../../components/VylireLogo";
import { API_BASE } from "../../lib/api";
import { formatBRL, formatDateTimeBR } from "../../lib/format";
import { useTheme } from "../theme/ThemeContext";

interface PortalCustomer {
  id: string;
  name: string;
  customer_type: string;
  address: string | null;
}

interface PortalProduct {
  id: string;
  sku: string;
  name: string;
  unit: string;
  effective_price: string;
  price_tier_label: string;
}

interface PortalOrder {
  id: string;
  order_number: number;
  status: string;
  delivery_mode: string;
  total_amount: string;
  created_at: string;
}

export function PortalPage() {
  const { theme, toggleTheme } = useTheme();
  const [token, setToken] = useState<string | null>(null);
  const [customer, setCustomer] = useState<PortalCustomer | null>(null);
  const [catalog, setCatalog] = useState<PortalProduct[]>([]);
  const [orders, setOrders] = useState<PortalOrder[]>([]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [cart, setCart] = useState<Record<string, number>>({});
  const [deliveryMode, setDeliveryMode] = useState("delivery");
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);

  const loadPortalData = async (tok: string) => {
    const headers = { Authorization: `Bearer ${tok}` };
    const [catRes, ordRes] = await Promise.all([
      fetch(`${API_BASE}/portal/catalog`, { headers }),
      fetch(`${API_BASE}/portal/orders`, { headers }),
    ]);
    if (catRes.ok) setCatalog((await catRes.json()) as PortalProduct[]);
    if (ordRes.ok) setOrders((await ordRes.json()) as PortalOrder[]);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch(`${API_BASE}/portal/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      setError("E-mail ou senha inválidos para o Portal do Cliente.");
      return;
    }
    const data = (await res.json()) as { access_token: string; customer: PortalCustomer };
    setToken(data.access_token);
    setCustomer(data.customer);
    await loadPortalData(data.access_token);
  };

  const handleSubmitOrder = async () => {
    if (!token) return;
    const items = Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([product_id, quantity]) => ({ product_id, quantity }));
    if (items.length === 0) return;

    const res = await fetch(`${API_BASE}/portal/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ delivery_mode: deliveryMode, items }),
    });
    if (res.ok) {
      const created = (await res.json()) as PortalOrder;
      setCart({});
      setOrderSuccess(`Pedido #${created.order_number} enviado (${formatBRL(created.total_amount)})!`);
      await loadPortalData(token);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-[#17182B] dark:bg-[#0B0D17] dark:text-slate-100">
      <header className="flex h-14 items-center justify-between border-b border-[#E6E8F0] bg-white px-4 dark:border-[#242942] dark:bg-[#131626] sm:px-6">
        <div className="flex items-center gap-2.5">
          <VylireLogo variant="compact" size="sm" />
          <span className="rounded-md bg-[#ECECFF] px-2 py-0.5 text-[10px] font-semibold text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300">
            Portal do Cliente
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-full bg-slate-50 p-2 dark:bg-slate-800 dark:text-amber-400"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link
            to="/"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-semibold dark:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Painel Interno
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        {!token ? (
          <form
            onSubmit={(e) => void handleLogin(e)}
            className="mx-auto max-w-sm space-y-3 rounded-xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]"
          >
            <h1 className="text-xs font-semibold uppercase tracking-wide">Acesso do Cliente (B2B / Varejo)</h1>
            <p className="text-xs text-slate-400 dark:text-slate-400">
              Entre com o acesso habilitado pela empresa no CRM para consultar sua tabela de preços e
              realizar pedidos.
            </p>
            {error && <p className="text-xs font-semibold text-[#F43F5E]">{error}</p>}
            <input
              type="email"
              required
              placeholder="E-mail do cliente"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="password"
              required
              placeholder="Senha"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-[#5B5CE6] py-2 text-xs font-semibold text-white"
            >
              Entrar no Portal
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
              <div>
                <h1 className="text-xs font-semibold">{customer?.name}</h1>
                <p className="text-xs text-slate-400 dark:text-slate-400">
                  Perfil: {customer?.customer_type} • {customer?.address ?? "Retirada/A combinar"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setToken(null);
                  setCustomer(null);
                }}
                className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-semibold dark:bg-slate-800"
              >
                Sair
              </button>
            </div>

            {orderSuccess && (
              <div className="rounded-xl bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                {orderSuccess}
              </div>
            )}

            <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-400">
                  <ShoppingCart className="h-4 w-4 text-[#5B5CE6]" />
                  Catálogo com Sua Tabela Exclusiva
                </h2>
                <select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                >
                  <option value="delivery">Receber no Endereço</option>
                  <option value="pickup">Retirar na Empresa</option>
                </select>
              </div>

              <div className="space-y-2">
                {catalog.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/70"
                  >
                    <div>
                      <p className="font-bold">{p.name}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-400">
                        {formatBRL(p.effective_price)} / {p.unit} •{" "}
                        <span className="text-[#5B5CE6] dark:text-sky-400">{p.price_tier_label}</span>
                      </p>
                    </div>
                    <input
                      type="number"
                      min="0"
                      value={cart[p.id] ?? 0}
                      onChange={(e) =>
                        setCart((prev) => ({ ...prev, [p.id]: Number(e.target.value) }))
                      }
                      className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-center text-xs"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void handleSubmitOrder()}
                className="mt-3 rounded-lg bg-[#5B5CE6] px-3 py-1.5 text-[11px] font-medium text-white"
              >
                Enviar Pedido
              </button>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
              <h2 className="mb-2 text-xs font-bold uppercase text-slate-400">Meus Pedidos</h2>
              <div className="space-y-1.5 text-xs">
                {orders.map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/70"
                  >
                    <span>
                      <strong>#{o.order_number}</strong> • {formatDateTimeBR(o.created_at)}
                    </span>
                    <span className="font-semibold">
                      {o.status} — {formatBRL(o.total_amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
