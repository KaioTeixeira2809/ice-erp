import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSearch } from "lucide-react";

import { apiRequest } from "../../lib/api";

interface AuditEntry {
  id: string;
  actor_user_id: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  reason: string | null;
  ip_address: string | null;
  created_at: string;
}

export function AuditLogsPage() {
  const [entityFilter, setEntityFilter] = useState("");

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["audit-logs", entityFilter],
    queryFn: () => {
      const qs = entityFilter ? `?entity_type=${encodeURIComponent(entityFilter)}` : "";
      return apiRequest<AuditEntry[]>(`/iam/audit-logs${qs}`);
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xs font-semibold text-slate-700 dark:text-slate-100">Trilha de Auditoria</h1>
          <p className="text-xs text-slate-400 dark:text-slate-400">
            Histórico imutável de acessos, alterações de permissões e regras da empresa.
          </p>
        </div>

        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#17182B] dark:border-[#242942] dark:bg-[#131626] dark:text-slate-100"
        >
          <option value="">Todas as entidades</option>
          <option value="auth">Autenticação</option>
          <option value="user">Usuários</option>
          <option value="role">Perfis RBAC</option>
          <option value="employee">Colaboradores</option>
          <option value="company_settings">Configurações</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {isLoading ? (
          <p className="p-6 text-xs text-slate-400 dark:text-slate-400">Carregando registros...</p>
        ) : logs.length === 0 ? (
          <div className="flex items-center gap-2 p-6 text-xs text-slate-400 dark:text-slate-400">
            <FileSearch className="h-4 w-4" />
            Nenhum evento encontrado para o filtro atual.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-xs">
              <thead className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50 text-[11px] uppercase text-slate-400 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2">Data / Hora</th>
                  <th className="px-3 py-2">Entidade</th>
                  <th className="px-3 py-2">Ação</th>
                  <th className="px-3 py-2">Alteração</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-400 dark:text-slate-400">
                      {new Date(log.created_at).toLocaleString("pt-BR")}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-200">
                      {log.entity_type}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-400 dark:text-slate-300">
                      {log.old_values && (
                        <div className="text-rose-700 dark:text-rose-300">
                          Antes: {JSON.stringify(log.old_values)}
                        </div>
                      )}
                      {log.new_values && (
                        <div className="text-emerald-700 dark:text-emerald-300">
                          Depois: {JSON.stringify(log.new_values)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
