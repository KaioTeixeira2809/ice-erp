import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, PlusCircle } from "lucide-react";

import { FieldHint } from "../../components/FieldHint";
import { apiRequest } from "../../lib/api";
import { formatBRL, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface Product {
  id: string;
  sku: string;
  name: string;
  item_type: string;
  unit: string;
  weight_kg: string;
  estimated_cost: string;
  default_price: string;
  wholesale_price: string | null;
  distributor_price: string | null;
  min_stock: string;
}

interface SimResult {
  total_estimated_cost: string;
  recommended_price: string;
  current_price: string;
  price_difference: string;
  unit_contribution_margin: string;
  effective_margin_pct: string;
  recommendation_note: string;
}

export function ProductsAndPricingPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canManage = hasPermission("products:manage");

  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [itemType, setItemType] = useState("finished_ice");
  const [weightKg, setWeightKg] = useState("5");
  const [price, setPrice] = useState("8.00");
  const [cost, setCost] = useState("2.50");
  const [minStock, setMinStock] = useState("30");

  // Simulador
  const [simCurr, setSimCurr] = useState("8.00");
  const [simBase, setSimBase] = useState("2.20");
  const [simPack, setSimPack] = useState("0.35");
  const [simEnergy, setSimEnergy] = useState("0.45");
  const [simFuel, setSimFuel] = useState("0.40");
  const [simIndirect, setSimIndirect] = useState("0.50");
  const [simDesiredMargin, setSimDesiredMargin] = useState("40");
  const [simResult, setSimResult] = useState<SimResult | null>(null);

  const { data: products = [] } = useQuery({
    queryKey: ["catalog-products"],
    queryFn: () => apiRequest<Product[]>("/catalog/products"),
  });

  const createProduct = useMutation({
    mutationFn: () =>
      apiRequest("/catalog/products", {
        method: "POST",
        body: JSON.stringify({
          sku,
          name,
          item_type: itemType,
          weight_kg: weightKg,
          default_price: price,
          estimated_cost: cost,
          min_stock: minStock,
        }),
      }),
    onSuccess: () => {
      setSku("");
      setName("");
      void qc.invalidateQueries({ queryKey: ["catalog-products"] });
    },
  });

  const runSimulation = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<SimResult>("/catalog/simulate-price", {
      method: "POST",
      body: JSON.stringify({
        current_price: simCurr,
        production_or_purchase_cost: simBase,
        packaging_cost: simPack,
        energy_cost: simEnergy,
        fuel_cost: simFuel,
        indirect_allocated_cost: simIndirect,
        desired_margin_pct: simDesiredMargin,
      }),
    });
    setSimResult(res);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {canManage && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createProduct.mutate();
            }}
            className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
              <PlusCircle className="h-4 w-4 text-[#5B5CE6]" />
              Cadastrar Novo Produto / Insumo
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Código SKU (ex: GELO-20KG)"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Nome do produto"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              >
                <option value="finished_ice">Gelo Acabado</option>
                <option value="packaging">Embalagem</option>
                <option value="supply">Insumo</option>
                <option value="operational">Material Operacional</option>
              </select>
              <input
                type="number"
                step="0.1"
                placeholder="Peso (kg)"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Preço venda (R$)"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Custo estimado (R$)"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
            </div>
            <input
              type="number"
              placeholder="Estoque mínimo"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-xs font-medium text-white"
            >
              Cadastrar Produto
            </button>
          </form>
        )}

        {/* Simulador de Formação de Preços */}
        <form
          onSubmit={runSimulation}
          className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
            <Calculator className="h-4 w-4 text-[#10B981]" />
            Simulador de Formação de Preço
            <FieldHint text="Calcula o preço ideal cobrindo custos diretos, rateio indireto, taxas e margem desejada sem alterar a tabela atual." />
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-400">
            Simula preço recomendado e margem sem alterar automaticamente os preços vigentes.
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 text-xs">
            <label>
              Preço Atual (R$)
              <input
                type="number"
                step="0.01"
                value={simCurr}
                onChange={(e) => setSimCurr(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5"
              />
            </label>
            <label>
              Prod./Aquisição (R$)
              <input
                type="number"
                step="0.01"
                value={simBase}
                onChange={(e) => setSimBase(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5"
              />
            </label>
            <label>
              Embalagem (R$)
              <input
                type="number"
                step="0.01"
                value={simPack}
                onChange={(e) => setSimPack(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5"
              />
            </label>
            <label>
              Energia/Água (R$)
              <input
                type="number"
                step="0.01"
                value={simEnergy}
                onChange={(e) => setSimEnergy(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5"
              />
            </label>
            <label>
              Combustível (R$)
              <input
                type="number"
                step="0.01"
                value={simFuel}
                onChange={(e) => setSimFuel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5"
              />
            </label>
            <label>
              Rateio/Margem (%)
              <div className="mt-1 grid grid-cols-2 gap-1">
                <input
                  type="number"
                  step="0.01"
                  value={simIndirect}
                  onChange={(e) => setSimIndirect(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2 py-1.5"
                />
                <input
                  type="number"
                  step="1"
                  value={simDesiredMargin}
                  onChange={(e) => setSimDesiredMargin(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2 py-1.5"
                />
              </div>
            </label>
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#10B981] px-3 py-1.5 text-[11px] font-medium text-white"
          >
            Simular Preço Ideal
          </button>

          {simResult && (
            <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70 text-xs">
              <div className="flex flex-wrap gap-4 font-bold text-slate-700 dark:text-slate-100">
                <span>Custo Total: {formatBRL(simResult.total_estimated_cost)}</span>
                <span className="text-[#5B5CE6]">
                  Recomendado: {formatBRL(simResult.recommended_price)}
                </span>
                <span className="text-[#10B981]">
                  Margem Atual: {simResult.effective_margin_pct}%
                </span>
              </div>
              <p className="mt-1 text-slate-400 dark:text-slate-400">{simResult.recommendation_note}</p>
            </div>
          )}
        </form>
      </div>

      {/* Tabela Catálogo */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">Catálogo Central de Produtos</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-xs">
            <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-2.5 py-2">SKU / Nome</th>
                <th className="px-2.5 py-2">Categoria</th>
                <th className="px-2.5 py-2">Peso</th>
                <th className="px-2.5 py-2">Custo Est.</th>
                <th className="px-2.5 py-2">Varejo</th>
                <th className="px-2.5 py-2">Atacado / Dist.</th>
                <th className="px-2.5 py-2">Est. Mínimo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="px-2.5 py-2">
                    <p className="font-bold text-slate-700 dark:text-slate-100">{p.name}</p>
                    <p className="font-mono text-[11px] text-slate-400 dark:text-slate-400">{p.sku}</p>
                  </td>
                  <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">{p.item_type}</td>
                  <td className="px-2.5 py-2 text-xs">{formatNumber(p.weight_kg, 1)} kg</td>
                  <td className="px-2.5 py-2 font-medium">{formatBRL(p.estimated_cost)}</td>
                  <td className="px-2.5 py-2 font-bold text-[#5B5CE6]">{formatBRL(p.default_price)}</td>
                  <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">
                    {p.wholesale_price ? formatBRL(p.wholesale_price) : "—"} /{" "}
                    {p.distributor_price ? formatBRL(p.distributor_price) : "—"}
                  </td>
                  <td className="px-2.5 py-2 text-xs">
                    {formatNumber(p.min_stock)} {p.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
