import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fuel, MapPin, Truck } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { formatBRL, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface Delivery {
  id: string;
  order_number: number | null;
  customer_name: string | null;
  address: string | null;
  region: string | null;
  status: string;
  prep_minutes: number | null;
  transit_minutes: number | null;
  total_minutes: number | null;
  vehicle_id: string | null;
}

interface Vehicle {
  id: string;
  name: string;
  model: string;
  plate: string;
  current_km: number;
}

interface VehicleExpense {
  id: string;
  vehicle_id: string;
  log_type: string;
  log_date: string;
  odometer_km: number;
  cost_amount: string;
  description: string | null;
}

interface RouteGroup {
  region: string;
  count: number;
  deliveries: Delivery[];
}

export function LogisticsAndFleetPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canDeliver = hasPermission("deliveries:manage");
  const canVehicles = hasPermission("vehicles:manage");

  const [vName, setVName] = useState("");
  const [vModel, setVModel] = useState("");
  const [vPlate, setVPlate] = useState("");
  const [vKm, setVKm] = useState("0");

  const [expVehicleId, setExpVehicleId] = useState("");
  const [expType, setExpType] = useState("abastecimento");
  const [expKm, setExpKm] = useState("0");
  const [expCost, setExpCost] = useState("150.00");

  const { data: deliveries = [] } = useQuery({
    queryKey: ["deliveries"],
    queryFn: () => apiRequest<Delivery[]>("/logistics/deliveries"),
  });

  const { data: routeGroups = [] } = useQuery({
    queryKey: ["routes-grouped"],
    queryFn: () => apiRequest<RouteGroup[]>("/logistics/routes-grouped"),
  });

  const { data: vehicles = [] } = useQuery({
    queryKey: ["vehicles"],
    queryFn: () => apiRequest<Vehicle[]>("/logistics/vehicles"),
    enabled: hasPermission("vehicles:read"),
  });

  const { data: expenses = [] } = useQuery({
    queryKey: ["vehicle-expenses"],
    queryFn: () => apiRequest<VehicleExpense[]>("/logistics/vehicle-expenses"),
    enabled: hasPermission("vehicles:read"),
  });

  const updateDelivery = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest<Delivery>(`/logistics/deliveries/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ["deliveries"] });
      const prev = qc.getQueryData<Delivery[]>(["deliveries"]);
      qc.setQueryData<Delivery[]>(["deliveries"], (old) =>
        old ? old.map((d) => (d.id === id ? { ...d, status } : d)) : old,
      );
      return { prev };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["deliveries"] });
      void qc.invalidateQueries({ queryKey: ["routes-grouped"] });
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["recent-orders-dash"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
      void qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      void qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
      void qc.invalidateQueries({ queryKey: ["calendar-month"] });
      void qc.invalidateQueries({ queryKey: ["day-summary"] });
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["deliveries"], ctx.prev);
    },
  });

  const createVehicle = useMutation({
    mutationFn: () =>
      apiRequest("/logistics/vehicles", {
        method: "POST",
        body: JSON.stringify({
          name: vName,
          model: vModel,
          plate: vPlate,
          current_km: Number(vKm),
        }),
      }),
    onSuccess: () => {
      setVName("");
      setVModel("");
      setVPlate("");
      void qc.invalidateQueries({ queryKey: ["vehicles"] });
    },
  });

  const createExpense = useMutation({
    mutationFn: () =>
      apiRequest("/logistics/vehicle-expenses", {
        method: "POST",
        body: JSON.stringify({
          vehicle_id: expVehicleId,
          log_type: expType,
          odometer_km: Number(expKm),
          cost_amount: expCost,
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["vehicle-expenses"] });
      void qc.invalidateQueries({ queryKey: ["vehicles"] });
    },
  });

  const nextAction = (status: string): { label: string; next: string } | null => {
    if (status === "pendente") return { label: "Iniciar Separação", next: "em_preparacao" };
    if (status === "em_preparacao") return { label: "Pronto p/ Sair", next: "pronto" };
    if (status === "pronto") return { label: "Saiu p/ Entrega", next: "saiu_entrega" };
    if (status === "saiu_entrega") return { label: "Marcar Entregue", next: "entregue" };
    return null;
  };

  return (
    <div className="space-y-4">
      {/* Fila de Entregas (Operação 1 toque no celular) */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-white">
            <Truck className="h-4 w-4 text-[#5B5CE6]" />
            Fila de Entregas (Preparação x Deslocamento)
          </div>
          {routeGroups.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {routeGroups.map((g) => (
                <span
                  key={g.region}
                  className="rounded-lg bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {g.region}: {g.count}
                </span>
              ))}
            </div>
          )}
        </div>
        {deliveries.length === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-400">Nenhuma entrega vinculada a pedidos ainda.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {deliveries.map((d) => {
              const btn = nextAction(d.status);
              return (
                <div
                  key={d.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/60"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-100">
                        Pedido #{d.order_number} — {d.customer_name}
                      </span>
                      <span className="rounded-full border border-[#E6E8F0] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5B5CE6] dark:border-[#242942] dark:bg-[#131626] dark:text-indigo-300">
                        {d.status}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-400 dark:text-slate-400">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      {d.address ?? "Endereço não informado"} {d.region ? `(${d.region})` : ""}
                    </p>
                    {(d.prep_minutes !== null || d.transit_minutes !== null) && (
                      <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">
                        Preparação: {d.prep_minutes ?? 0} min • Deslocamento:{" "}
                        {d.transit_minutes ?? 0} min
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {d.address && (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.address)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-[#5B5CE6] hover:underline"
                      >
                        Abrir no Maps
                      </a>
                    )}
                    {canDeliver && btn && (
                      <button
                        type="button"
                        onClick={() => updateDelivery.mutate({ id: d.id, status: btn.next })}
                        className="rounded-xl bg-[#5B5CE6] px-3.5 py-2 text-xs font-semibold text-white"
                      >
                        {btn.label}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Veículos e Custos de Frota */}
      {hasPermission("vehicles:read") && (
        <div className="grid gap-4 lg:grid-cols-2">
          {canVehicles && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createVehicle.mutate();
              }}
              className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
            >
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-100">Cadastrar Veículo Próprio</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="Apelido (ex: Fiorino Branca)"
                  value={vName}
                  onChange={(e) => setVName(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Modelo"
                  value={vModel}
                  onChange={(e) => setVModel(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Placa"
                  value={vPlate}
                  onChange={(e) => setVPlate(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  placeholder="KM Atual"
                  value={vKm}
                  onChange={(e) => setVKm(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#5B5CE6] px-3 py-1.5 text-[11px] font-medium text-white"
              >
                Salvar Veículo
              </button>

              <div className="space-y-1.5 pt-2 text-xs">
                {vehicles.map((v) => (
                  <div
                    key={v.id}
                    className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-800/70"
                  >
                    <span className="font-semibold">
                      {v.name} ({v.plate})
                    </span>
                    <span className="text-slate-400 dark:text-slate-400">{formatNumber(v.current_km)} km</span>
                  </div>
                ))}
              </div>
            </form>
          )}

          {canVehicles && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createExpense.mutate();
              }}
              className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
                <Fuel className="h-4 w-4 text-[#10B981]" />
                Abastecimento e Manutenção de Veículo
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  required
                  value={expVehicleId}
                  onChange={(e) => setExpVehicleId(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                >
                  <option value="">Veículo...</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <select
                  value={expType}
                  onChange={(e) => setExpType(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                >
                  <option value="abastecimento">Combustível</option>
                  <option value="oleo">Troca de Óleo</option>
                  <option value="pneus">Pneus</option>
                  <option value="manutencao">Manutenção</option>
                  <option value="seguro">Seguro / Doc</option>
                </select>
                <input
                  type="number"
                  placeholder="Odômetro (KM)"
                  value={expKm}
                  onChange={(e) => setExpKm(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Valor (R$)"
                  value={expCost}
                  onChange={(e) => setExpCost(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#10B981] px-3 py-1.5 text-[11px] font-medium text-white"
              >
                Lançar Custo Frota
              </button>

              <div className="space-y-1.5 pt-2 text-xs">
                {expenses.slice(0, 5).map((ex) => (
                  <div
                    key={ex.id}
                    className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-800/70"
                  >
                    <span>
                      {ex.log_type} ({formatNumber(ex.odometer_km)} km)
                    </span>
                    <span className="font-bold text-[#F43F5E]">{formatBRL(ex.cost_amount)}</span>
                  </div>
                ))}
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
