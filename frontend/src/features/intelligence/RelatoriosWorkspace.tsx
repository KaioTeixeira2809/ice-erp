import { useState } from "react";

import { WorkspaceTabs } from "../../components/WorkspaceTabs";
import { useAuth } from "../auth/AuthContext";
import { ImportAndReconciliationPage } from "../automation/ImportAndReconciliationPage";
import { GoalsAndIntelligencePage } from "./GoalsAndIntelligencePage";

export function RelatoriosWorkspace() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"bi" | "imports">("bi");

  return (
    <div>
      <WorkspaceTabs
        active={tab}
        onChange={setTab}
        tabs={[
          {
            id: "bi",
            label: "Análises, Metas & Exportação",
            visible: hasPermission("reports:read") || hasPermission("intelligence:read"),
          },
          {
            id: "imports",
            label: "Importar Planilhas & Extrato",
            visible: hasPermission("finance:read"),
          },
        ]}
      />
      {tab === "bi" && <GoalsAndIntelligencePage />}
      {tab === "imports" && <ImportAndReconciliationPage />}
    </div>
  );
}
