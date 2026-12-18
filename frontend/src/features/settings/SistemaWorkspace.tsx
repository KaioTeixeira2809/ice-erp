import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";

import { WorkspaceTabs } from "../../components/WorkspaceTabs";
import { useAuth } from "../auth/AuthContext";
import { AuditLogsPage } from "../iam/AuditLogsPage";
import { UsersAndRolesPage } from "../iam/UsersAndRolesPage";
import { CompanySettingsPage } from "../settings/CompanySettingsPage";

export function SistemaWorkspace() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"team" | "settings" | "audit" | "portal">("team");

  return (
    <div>
      <WorkspaceTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "team", label: "Equipe & Permissões", visible: hasPermission("users:read") },
          { id: "settings", label: "Regras da Empresa", visible: hasPermission("settings:read") },
          { id: "audit", label: "Auditoria", visible: hasPermission("audit:read") },
          { id: "portal", label: "Portal do Cliente" },
        ]}
      />
      {tab === "team" && <UsersAndRolesPage />}
      {tab === "settings" && <CompanySettingsPage />}
      {tab === "audit" && <AuditLogsPage />}
      {tab === "portal" && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-[#111827]">
          <h2 className="text-xs font-semibold">Portal Externo de Pedidos (Clientes e Atacadistas)</h2>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Clientes habilitados na aba <strong>Vendas → Clientes</strong> podem acessar diretamente o
            portal para ver sua tabela de preços e enviar pedidos sem acesso ao painel interno.
          </p>
          <Link
            to="/portal"
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#5B5CE6] px-3.5 py-2 text-xs font-semibold text-white dark:bg-blue-600"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir Portal do Cliente (/portal)
          </Link>
        </div>
      )}
    </div>
  );
}
