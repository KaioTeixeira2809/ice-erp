import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Brain,
  CalendarClock,
  Download,
  MessageSquare,
  Sparkles,
  Target,
} from "lucide-react";

import { apiRequest, downloadAuthenticatedFile } from "../../lib/api";
import { formatBRL, formatNumber } from "../../lib/format";
import { useAuth } from "../auth/AuthContext";

interface GoalPanel {
  id: string;
  title: string;
  metric_key: string;
  target_value: string;
  unit: string;
  realized_value: string;
  expected_to_date: string;
  achievement_pct: string;
  traffic_light: "green" | "yellow" | "red" | "gray";
  status_reason: string;
}

interface GoalSuggestion {
  metric_key: string;
  title: string;
  unit: string;
  suggested_target: string;
  rationale: string;
}

interface Insight {
  id: string;
  identified: string;
  trigger_indicator: string;
  supporting_data: string;
  potential_impact: string;
  recommended_action: string;
  priority: string;
}

interface PlanningSuggestion {
  kind: string;
  title: string;
  rationale: string;
}

interface AbcItem {
  label: string;
  revenue: string;
  share_pct: string;
  cumulative_pct: string;
  abc_class: "A" | "B" | "C";
}

interface AdvancedAnalytics {
  abc_customers: AbcItem[];
  abc_products: AbcItem[];
  top3_customer_concentration_pct: string;
  avg_receivable_days: string;
  avg_payable_days: string;
  financial_cycle_days: string;
  demand_forecast_next_30d_units: string;
  forecast_note: string;
}

interface AssistantAnswer {
  answer: string;
  facts: string[];
  mode: string;
}

const LIGHT_STYLES: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900",
  yellow: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900",
  red: "bg-rose-50 text-[#F43F5E] border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900",
  gray: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
};

export function GoalsAndIntelligencePage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  const [gTitle, setGTitle] = useState("");
  const [gMetric, setGMetric] = useState("revenue");
  const [gTarget, setGTarget] = useState("15000");

  const [question, setQuestion] = useState("");
  const [assistantAns, setAssistantAns] = useState<AssistantAnswer | null>(null);

  const { data: insights = [] } = useQuery({
    queryKey: ["intelligence-insights"],
    queryFn: () => apiRequest<Insight[]>("/operations/intelligence-insights"),
  });

  const { data: planning = [] } = useQuery({
    queryKey: ["planning-suggestions"],
    queryFn: () => apiRequest<PlanningSuggestion[]>("/operations/planning-suggestions"),
  });

  const { data: advanced } = useQuery({
    queryKey: ["advanced-analytics"],
    queryFn: () => apiRequest<AdvancedAnalytics>("/reports/advanced-analytics"),
    enabled: hasPermission("reports:read"),
  });

  const { data: goals = [] } = useQuery({
    queryKey: ["goals-panel"],
    queryFn: () => apiRequest<GoalPanel[]>("/goals"),
    enabled: hasPermission("goals:read"),
  });

  const { data: suggestions = [] } = useQuery({
    queryKey: ["goals-suggestions"],
    queryFn: () => apiRequest<GoalSuggestion[]>("/goals/suggestions"),
    enabled: hasPermission("goals:read"),
  });

  const createGoal = useMutation({
    mutationFn: (payload: { title: string; metric_key: string; target_value: string; unit: string }) => {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
      return apiRequest("/goals", {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          period_start: start,
          period_end: end,
          polarity: payload.metric_key === "loss_pct" ? "lower_better" : "higher_better",
        }),
      });
    },
    onSuccess: () => {
      setGTitle("");
      void qc.invalidateQueries({ queryKey: ["goals-panel"] });
    },
  });

  const askAssistant = useMutation({
    mutationFn: () =>
      apiRequest<AssistantAnswer>("/operations/ask-assistant", {
        method: "POST",
        body: JSON.stringify({ question }),
      }),
    onSuccess: (data) => setAssistantAns(data),
  });

  return (
    <div className="space-y-4">
      {/* Assistente Analítico Read-Only */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#5B5CE6] dark:text-sky-400">
          <MessageSquare className="h-4 w-4" />
          Pergunte sobre sua Operação (Somente Leitura sobre Dados Reais)
        </div>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            askAssistant.mutate();
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            required
            placeholder="Ex: Qual custo de produção vs revenda? / O que preciso produzir? / Resumo do mês"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="min-w-60 flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={askAssistant.isPending}
            className="rounded-lg bg-[#5B5CE6] px-3.5 py-1.5 text-xs font-semibold text-white"
          >
            Analisar
          </button>
        </form>
        {assistantAns && (
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/70">
            <p className="font-semibold text-slate-700 dark:text-white">{assistantAns.answer}</p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-400 dark:text-slate-400">
              {assistantAns.facts.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Análises Avançadas: Curva ABC & Ciclo Financeiro */}
      {advanced && (
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white">
              <BarChart3 className="h-4 w-4 text-[#5B5CE6]" />
              Análises Avançadas — Curva ABC & Previsão de Demanda
            </div>
            <span className="text-[11px] text-slate-400 dark:text-slate-400">
              Previsão 30d: <strong className="text-[#10B981]">{advanced.demand_forecast_next_30d_units} un</strong> •
              Concentração Top 3 Clientes:{" "}
              <strong>{advanced.top3_customer_concentration_pct}%</strong> • Ciclo:{" "}
              <strong>{advanced.financial_cycle_days}d</strong>
            </span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="mb-1.5 text-[11px] font-bold text-slate-400 dark:text-slate-400">
                Curva ABC de Clientes
              </p>
              <div className="space-y-1 text-xs">
                {advanced.abc_customers.slice(0, 5).map((c) => (
                  <div
                    key={c.label}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-800/70"
                  >
                    <span className="truncate font-medium">
                      <span className="mr-1.5 rounded bg-[#5B5CE6]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#5B5CE6] dark:text-sky-400">
                        {c.abc_class}
                      </span>
                      {c.label}
                    </span>
                    <span className="shrink-0 font-semibold">
                      {formatBRL(c.revenue)} ({c.share_pct}%)
                    </span>
                  </div>
                ))}
                {advanced.abc_customers.length === 0 && (
                  <p className="text-[11px] text-slate-400">Sem vendas para compor ABC.</p>
                )}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-bold text-slate-400 dark:text-slate-400">
                Curva ABC de Produtos
              </p>
              <div className="space-y-1 text-xs">
                {advanced.abc_products.slice(0, 5).map((p) => (
                  <div
                    key={p.label}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-800/70"
                  >
                    <span className="truncate font-medium">
                      <span className="mr-1.5 rounded bg-[#10B981]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                        {p.abc_class}
                      </span>
                      {p.label}
                    </span>
                    <span className="shrink-0 font-semibold">
                      {formatBRL(p.revenue)} ({p.share_pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Diagnósticos + Planejamento */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white">
            <Brain className="h-4 w-4 text-[#5B5CE6]" />
            Inteligência Gerencial ({insights.length})
          </div>
          <div className="space-y-2">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold">{ins.identified}</span>
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#F43F5E]">
                    {ins.priority}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-400">
                  {ins.supporting_data} →{" "}
                  <strong className="text-[#5B5CE6] dark:text-sky-400">
                    {ins.recommended_action}
                  </strong>
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white">
            <CalendarClock className="h-4 w-4 text-[#10B981]" />
            Planejamento Automático
          </div>
          {planning.length === 0 ? (
            <p className="text-xs text-slate-400">Sem pendências operacionais.</p>
          ) : (
            <div className="space-y-2">
              {planning.map((pl, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60"
                >
                  <p className="font-bold">{pl.title}</p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-400">{pl.rationale}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Metas e Faróis */}
      {hasPermission("goals:read") && (
        <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white">
            <Target className="h-4 w-4 text-[#5B5CE6]" />
            Metas e Faróis Proporcionais
          </div>

          {hasPermission("goals:manage") && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createGoal.mutate({
                  title: gTitle || "Meta Mensal",
                  metric_key: gMetric,
                  target_value: gTarget,
                  unit: gMetric === "revenue" ? "BRL" : gMetric.includes("pct") ? "%" : "un",
                });
              }}
              className="grid gap-2 sm:grid-cols-4"
            >
              <input
                required
                placeholder="Nome da meta"
                value={gTitle}
                onChange={(e) => setGTitle(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              />
              <select
                value={gMetric}
                onChange={(e) => setGMetric(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="revenue">Faturamento (R$)</option>
                <option value="bags_sold">Sacos Vendidos</option>
                <option value="production_bags">Produção (Sacos)</option>
                <option value="on_time_pct">Pontualidade (%)</option>
                <option value="loss_pct">Máx. Perdas (%)</option>
              </select>
              <input
                type="number"
                step="0.01"
                required
                value={gTarget}
                onChange={(e) => setGTarget(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#5B5CE6] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Criar Meta
              </button>
            </form>
          )}

          {suggestions.length > 0 && hasPermission("goals:manage") && (
            <div className="grid gap-2 sm:grid-cols-2">
              {suggestions.map((s) => (
                <div
                  key={s.metric_key}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[#E7EDFF]/60 p-2.5 text-xs dark:bg-sky-950/30"
                >
                  <div>
                    <p className="font-bold flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 text-[#5B5CE6]" />
                      {s.title}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-400">{s.rationale}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      createGoal.mutate({
                        title: s.title,
                        metric_key: s.metric_key,
                        target_value: s.suggested_target,
                        unit: s.unit,
                      })
                    }
                    className="shrink-0 rounded-lg bg-[#10B981] px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Aceitar
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {goals.map((g) => (
              <div
                key={g.id}
                className={`rounded-xl border p-3 text-xs ${LIGHT_STYLES[g.traffic_light]}`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>{g.title}</span>
                  <span>{formatNumber(g.achievement_pct, 1)}%</span>
                </div>
                <p className="mt-1 text-[11px]">
                  Real: <strong>{formatNumber(g.realized_value, 1)}</strong> / Esperado:{" "}
                  {formatNumber(g.expected_to_date, 1)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Exportações */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#111827]">
        <span className="text-xs font-bold">Exportar Relatórios (Excel)</span>
        <div className="flex flex-wrap gap-1.5">
          {[
            ["sales", "Vendas"],
            ["receivables", "A Receber"],
            ["payables", "A Pagar"],
            ["production", "Produção"],
            ["deliveries", "Entregas"],
            ["purchases", "Compras"],
          ].map(([ds, lbl]) => (
            <button
              key={ds}
              type="button"
              onClick={() =>
                void downloadAuthenticatedFile(`/reports/export/${ds}?fmt=xlsx`, `ice-erp-${ds}.xlsx`)
              }
              className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] font-semibold hover:bg-blue-50 hover:text-[#5B5CE6] dark:bg-slate-800"
            >
              <Download className="h-3 w-3" />
              {lbl}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
