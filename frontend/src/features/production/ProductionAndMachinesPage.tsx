import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Factory, Wrench, PlusCircle } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { formatBRL, formatDateTimeBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface Machine {
  id: string;
  name: string;
  machine_type: string;
  manufacturer: string | null;
  nominal_capacity_kg_day: string | null;
  operational_status: string;
  investment_value: string;
}

interface Product {
  id: string;
  name: string;
  item_type: string;
}

interface Batch {
  id: string;
  batch_code: string;
  product_id: string;
  produced_quantity: string;
  approved_quantity: string;
  lost_quantity: string;
  finished_at: string;
}

export function ProductionAndMachinesPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canProd = hasPermission("production:manage");
  const canMach = hasPermission("machines:manage");

  // Máquina
  const [mName, setMName] = useState("");
  const [mCap, setMCap] = useState("1000");
  const [mValue, setMValue] = useState("15000");

  // Lote
  const [productId, setProductId] = useState("");
  const [machineId, setMachineId] = useState("");
  const [produced, setProduced] = useState("50");
  const [approved, setApproved] = useState("50");
  const [lost, setLost] = useState("0");
  const [unitCost, setUnitCost] = useState("2.40");
  const [supplyId, setSupplyId] = useState("");
  const [supplyQty, setSupplyQty] = useState("50");

  const { data: machines = [] } = useQuery({
    queryKey: ["machines"],
    queryFn: () => apiRequest<Machine[]>("/production/machines"),
    enabled: hasPermission("machines:read"),
  });

  const { data: products = [] } = useQuery({
    queryKey: ["catalog-products"],
    queryFn: () => apiRequest<Product[]>("/catalog/products"),
  });

  const { data: batches = [] } = useQuery({
    queryKey: ["production-batches"],
    queryFn: () => apiRequest<Batch[]>("/production/batches"),
  });

  const createMachine = useMutation({
    mutationFn: () =>
      apiRequest("/production/machines", {
        method: "POST",
        body: JSON.stringify({
          name: mName,
          nominal_capacity_kg_day: mCap || null,
          investment_value: mValue || "0",
        }),
      }),
    onSuccess: () => {
      setMName("");
      void qc.invalidateQueries({ queryKey: ["machines"] });
    },
  });

  const createBatch = useMutation({
    mutationFn: () =>
      apiRequest("/production/batches", {
        method: "POST",
        body: JSON.stringify({
          machine_id: machineId || null,
          product_id: productId,
          produced_quantity: produced,
          approved_quantity: approved,
          lost_quantity: lost,
          unit_estimated_cost: unitCost,
          consumptions:
            supplyId && Number(supplyQty) > 0
              ? [{ supply_product_id: supplyId, quantity: supplyQty }]
              : [],
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["production-batches"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["quality-occurrences"] });
      void qc.invalidateQueries({ queryKey: ["profitability"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
      void qc.invalidateQueries({ queryKey: ["intelligence-insights"] });
      void qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  });

  const iceProducts = products.filter((p) => p.item_type === "finished_ice");
  const supplyProducts = products.filter((p) => p.item_type !== "finished_ice");

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {canProd && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              createBatch.mutate();
            }}
            className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
              <Factory className="h-4 w-4 text-[#5B5CE6]" />
              Registrar Lote de Produção Própria
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-400">
              Alimenta estoque como Produção Própria, baixa insumos e registra perdas automaticamente.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                required
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              >
                <option value="">Produto acabado *</option>
                {iceProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={machineId}
                onChange={(e) => setMachineId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              >
                <option value="">Máquina (opcional)</option>
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="1"
                required
                placeholder="Qtd produzida"
                value={produced}
                onChange={(e) => {
                  setProduced(e.target.value);
                  setApproved(String(Math.max(0, Number(e.target.value) - Number(lost))));
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Aprovado"
                  value={approved}
                  onChange={(e) => setApproved(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Perda"
                  value={lost}
                  onChange={(e) => setLost(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs"
                />
              </div>
              <select
                value={supplyId}
                onChange={(e) => setSupplyId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              >
                <option value="">Embalagem consumida (opcional)</option>
                {supplyProducts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd emb."
                  value={supplyQty}
                  onChange={(e) => setSupplyQty(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Custo unit."
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={createBatch.isPending}
              className="rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-[11px] font-medium text-white"
            >
              Lançar Produção Concluída
            </button>
          </form>
        )}

        {canMach && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              createMachine.mutate();
            }}
            className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
              <PlusCircle className="h-4 w-4 text-[#10B981]" />
              Cadastrar Máquina / Equipamento
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-400">
              Informe os parâmetros reais levantados para calcular a capacidade instalada.
            </p>
            <input
              required
              placeholder="Identificação (ex: Máquina Cubo 01)"
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="number"
                placeholder="Capacidade nominal (kg/dia)"
                value={mCap}
                onChange={(e) => setMCap(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="number"
                placeholder="Valor investido (R$)"
                value={mValue}
                onChange={(e) => setMValue(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-[#10B981] px-3 py-1.5 text-[11px] font-medium text-white"
            >
              Salvar Equipamento
            </button>

            <div className="pt-2">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-400 dark:text-slate-400">
                <Wrench className="h-3.5 w-3.5" />
                Máquinas Cadastradas ({machines.length})
              </p>
              <div className="space-y-1.5 text-xs">
                {machines.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-800/70"
                  >
                    <span className="font-semibold text-slate-700 dark:text-slate-100">{m.name}</span>
                    <span className="text-slate-400 dark:text-slate-400">
                      {m.nominal_capacity_kg_day ? `${formatNumber(m.nominal_capacity_kg_day)} kg/dia` : "Cap. a levantar"} •{" "}
                      {formatBRL(m.investment_value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Lotes Recentes */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">Lotes de Produção ({batches.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-xs">
            <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-2.5 py-2">Lote</th>
                <th className="px-2.5 py-2">Produto</th>
                <th className="px-2.5 py-2">Produzido</th>
                <th className="px-2.5 py-2">Aprovado</th>
                <th className="px-2.5 py-2">Perda</th>
                <th className="px-2.5 py-2">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {batches.map((b) => {
                const prod = products.find((p) => p.id === b.product_id);
                return (
                  <tr key={b.id}>
                    <td className="px-2.5 py-2 font-mono text-xs font-bold text-[#5B5CE6]">
                      {b.batch_code}
                    </td>
                    <td className="px-2.5 py-2 font-semibold">{prod?.name ?? "—"}</td>
                    <td className="px-2.5 py-2">{formatNumber(b.produced_quantity)}</td>
                    <td className="px-2.5 py-2 font-bold text-[#10B981]">
                      {formatNumber(b.approved_quantity)}
                    </td>
                    <td className="px-2.5 py-2 text-[#F43F5E]">{formatNumber(b.lost_quantity)}</td>
                    <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">
                      {formatDateTimeBR(b.finished_at)}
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
