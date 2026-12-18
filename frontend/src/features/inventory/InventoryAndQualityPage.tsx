import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Boxes, SlidersHorizontal } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { formatBRL, formatDateTimeBR, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface Balance {
  id: string;
  product_id: string;
  product_sku: string;
  product_name: string;
  unit: string;
  origin_type: string;
  storage_location_name: string;
  quantity_on_hand: string;
  quantity_reserved: string;
  quantity_available: string;
  avg_unit_cost: string;
  below_minimum: boolean;
}

interface Movement {
  id: string;
  product_name: string;
  origin_type: string;
  movement_type: string;
  quantity_delta: string;
  balance_after: string;
  reference_type: string;
  notes: string | null;
  created_at: string;
}

interface Occurrence {
  id: string;
  occurrence_type: string;
  sector: string;
  affected_quantity: string;
  estimated_cost: string;
  description: string;
  status: string;
  occurred_at: string;
}

interface Product {
  id: string;
  name: string;
}

export function InventoryAndQualityPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"balances" | "movements" | "quality">("balances");

  const [adjProductId, setAdjProductId] = useState("");
  const [adjOrigin, setAdjOrigin] = useState("own_production");
  const [adjType, setAdjType] = useState("adjust_in");
  const [adjQty, setAdjQty] = useState("10");
  const [adjReason, setAdjReason] = useState("");

  const [occType, setOccType] = useState("produto_danificado");
  const [occSector, setOccSector] = useState("Estoque");
  const [occQty, setOccQty] = useState("2");
  const [occCost, setOccCost] = useState("15.00");
  const [occDesc, setOccDesc] = useState("");

  const { data: balances = [] } = useQuery({
    queryKey: ["inventory-balances"],
    queryFn: () => apiRequest<Balance[]>("/inventory/balances"),
  });

  const { data: movements = [] } = useQuery({
    queryKey: ["inventory-movements"],
    queryFn: () => apiRequest<Movement[]>("/inventory/movements"),
    enabled: tab === "movements",
  });

  const { data: occurrences = [] } = useQuery({
    queryKey: ["quality-occurrences"],
    queryFn: () => apiRequest<Occurrence[]>("/quality/occurrences"),
    enabled: tab === "quality" && hasPermission("quality:read"),
  });

  const { data: products = [] } = useQuery({
    queryKey: ["catalog-products"],
    queryFn: () => apiRequest<Product[]>("/catalog/products"),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      apiRequest("/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          product_id: adjProductId,
          origin_type: adjOrigin,
          movement_type: adjType,
          quantity_delta: adjQty,
          reason: adjReason,
        }),
      }),
    onSuccess: () => {
      setAdjReason("");
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
      void qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  });

  const createOccurrence = useMutation({
    mutationFn: () =>
      apiRequest("/quality/occurrences", {
        method: "POST",
        body: JSON.stringify({
          occurrence_type: occType,
          sector: occSector,
          affected_quantity: occQty,
          estimated_cost: occCost,
          description: occDesc,
        }),
      }),
    onSuccess: () => {
      setOccDesc("");
      void qc.invalidateQueries({ queryKey: ["quality-occurrences"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
      void qc.invalidateQueries({ queryKey: ["intelligence-insights"] });
      void qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200/80 bg-white p-1 dark:border-slate-800 dark:bg-[#111827]">
          <button
            type="button"
            onClick={() => setTab("balances")}
            className={`rounded-xl px-3 py-1.5 text-[11px] font-medium ${
              tab === "balances" ? "bg-[#5B5CE6] text-white" : "text-slate-400 dark:text-slate-400"
            }`}
          >
            Saldos por Origem ({balances.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("movements")}
            className={`rounded-xl px-3 py-1.5 text-[11px] font-medium ${
              tab === "movements" ? "bg-[#5B5CE6] text-white" : "text-slate-400 dark:text-slate-400"
            }`}
          >
            Kardex / Movimentações
          </button>
          {hasPermission("quality:read") && (
            <button
              type="button"
              onClick={() => setTab("quality")}
              className={`rounded-xl px-3 py-1.5 text-[11px] font-medium ${
                tab === "quality" ? "bg-[#5B5CE6] text-white" : "text-slate-400 dark:text-slate-400"
              }`}
            >
              Qualidade & Perdas
            </button>
          )}
        </div>
      </div>

      {tab === "balances" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">
              <Boxes className="h-4 w-4 text-[#5B5CE6]" />
              Posição Atual de Estoque (Origem Preservada)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-xs">
                <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="px-2.5 py-2">Produto</th>
                    <th className="px-2.5 py-2">Origem / Local</th>
                    <th className="px-2.5 py-2">Físico</th>
                    <th className="px-2.5 py-2">Reservado</th>
                    <th className="px-2.5 py-2">Livre</th>
                    <th className="px-2.5 py-2">Custo Médio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {balances.map((b) => (
                    <tr key={b.id}>
                      <td className="px-2.5 py-2">
                        <p className="font-bold text-slate-700 dark:text-slate-100">{b.product_name}</p>
                        {b.below_minimum && (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-[#DC4F5D] dark:bg-rose-500/15 dark:text-rose-300">
                            Abaixo do mínimo
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">
                        <p className="font-semibold text-slate-700 dark:text-slate-100">
                          {b.origin_type === "own_production"
                            ? "Produção Própria"
                            : b.origin_type === "third_party"
                              ? "Revenda Terceiros"
                              : "Insumos/Embalagens"}
                        </p>
                        <p>{b.storage_location_name}</p>
                      </td>
                      <td className="px-2.5 py-2 font-bold">
                        {formatNumber(b.quantity_on_hand)} {b.unit}
                      </td>
                      <td className="px-2.5 py-2 text-amber-600">
                        {formatNumber(b.quantity_reserved)} {b.unit}
                      </td>
                      <td className="px-2.5 py-2 font-bold text-[#10B981]">
                        {formatNumber(b.quantity_available)} {b.unit}
                      </td>
                      <td className="px-2.5 py-2">{formatBRL(b.avg_unit_cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {hasPermission("inventory:adjust") && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                adjustMutation.mutate();
              }}
              className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
                <SlidersHorizontal className="h-4 w-4 text-[#5B5CE6]" />
                Ajuste Autorizado / Conciliação Rastreável
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <select
                  required
                  value={adjProductId}
                  onChange={(e) => setAdjProductId(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                >
                  <option value="">Produto...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={adjOrigin}
                  onChange={(e) => setAdjOrigin(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                >
                  <option value="own_production">Produção Própria</option>
                  <option value="third_party">Revenda Terceiros</option>
                  <option value="supply">Insumo/Embalagem</option>
                </select>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                >
                  <option value="adjust_in">Entrada (+)</option>
                  <option value="adjust_out">Saída (-)</option>
                  <option value="loss_out">Perda / Avaria (-)</option>
                </select>
                <input
                  type="number"
                  min="1"
                  required
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <input
                  required
                  placeholder="Motivo obrigatório do ajuste..."
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  className="min-w-64 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-[11px] font-medium text-white"
                >
                  Aplicar Ajuste
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {tab === "movements" && (
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">Histórico Imutável de Movimentações</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-xs">
              <thead className="border-b border-slate-200/80 text-[11px] uppercase text-slate-400 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Data</th>
                  <th className="px-2.5 py-2">Produto / Origem</th>
                  <th className="px-2.5 py-2">Tipo</th>
                  <th className="px-2.5 py-2">Variação</th>
                  <th className="px-2.5 py-2">Saldo Após</th>
                  <th className="px-2.5 py-2">Obs.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">
                      {formatDateTimeBR(m.created_at)}
                    </td>
                    <td className="px-2.5 py-2">
                      <p className="font-semibold">{m.product_name}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-400">{m.origin_type}</p>
                    </td>
                    <td className="px-2.5 py-2 font-mono text-xs">{m.movement_type}</td>
                    <td
                      className={`px-2.5 py-2 font-bold ${
                        Number(m.quantity_delta) >= 0 ? "text-[#10B981]" : "text-[#F43F5E]"
                      }`}
                    >
                      {Number(m.quantity_delta) >= 0 ? "+" : ""}
                      {formatNumber(m.quantity_delta)}
                    </td>
                    <td className="px-2.5 py-2 font-semibold">{formatNumber(m.balance_after)}</td>
                    <td className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-400">{m.notes ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "quality" && (
        <div className="space-y-4">
          {hasPermission("quality:manage") && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createOccurrence.mutate();
              }}
              className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
                <AlertTriangle className="h-4 w-4 text-[#F43F5E]" />
                Registrar Perda / Ocorrência
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <select
                  value={occType}
                  onChange={(e) => setOccType(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                >
                  <option value="perda_producao">Perda de Produção</option>
                  <option value="produto_danificado">Produto Danificado</option>
                  <option value="embalagem_danificada">Embalagem Danificada</option>
                  <option value="erro_separacao">Erro de Separação</option>
                  <option value="falha_entrega">Falha de Entrega</option>
                  <option value="reclamacao_cliente">Reclamação de Cliente</option>
                  <option value="falha_equipamento">Falha de Equipamento</option>
                  <option value="problema_fornecedor">Problema Fornecedor</option>
                  <option value="divergencia_estoque">Divergência de Estoque</option>
                  <option value="problema_operacional">Problema Operacional</option>
                </select>
                <input
                  placeholder="Setor"
                  value={occSector}
                  onChange={(e) => setOccSector(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  placeholder="Qtd afetada"
                  value={occQty}
                  onChange={(e) => setOccQty(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Custo estimado (R$)"
                  value={occCost}
                  onChange={(e) => setOccCost(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <input
                  required
                  placeholder="Descrição do problema e causa..."
                  value={occDesc}
                  onChange={(e) => setOccDesc(e.target.value)}
                  className="min-w-64 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#F43F5E] px-3 py-1.5 text-[11px] font-medium text-white"
                >
                  Registrar Ocorrência
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-100">
              Ocorrências Registradas ({occurrences.length})
            </h2>
            <div className="space-y-2">
              {occurrences.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-700 dark:text-slate-100">
                      {o.occurrence_type} • {o.sector}
                    </p>
                    <p className="text-slate-400 dark:text-slate-400">{o.description}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-[#F43F5E]">{formatBRL(o.estimated_cost)}</p>
                    <p className="text-slate-400 dark:text-slate-400">{formatDateTimeBR(o.occurred_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
