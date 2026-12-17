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
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Trilha de Auditoria</h1>
          <p className="text-sm text-slate-500">
            Histórico imutável de acessos, alterações de permissões e regras da empresa.
          </p>
        </div>

        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">Todas as entidades</option>
          <option value="auth">Autenticação</option>
          <option value="user">Usuários</option>
          <option value="role">Perfis RBAC</option>
          <option value="employee">Colaboradores</option>
          <option value="company_settings">Configurações</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Carregando registros...</p>
        ) : logs.length === 0 ? (
          <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
            <FileSearch className="h-4 w-4" />
            Nenhum evento encontrado para o filtro atual.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Data / Hora</th>
                  <th className="px-4 py-3">Entidade</th>
                  <th className="px-4 py-3">Ação</th>
                  <th className="px-4 py-3">Alteração</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {new Date(log.created_at).toLocaleString("pt-BR")}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {log.entity_type}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      {log.old_values && (
                        <div className="text-rose-700">
                          Antes: {JSON.stringify(log.old_values)}
                        </div>
                      )}
                      {log.new_values && (
                        <div className="text-emerald-700">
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
