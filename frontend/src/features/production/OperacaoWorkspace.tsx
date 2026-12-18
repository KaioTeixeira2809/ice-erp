import { useState } from "react";

import { WorkspaceTabs } from "../../components/WorkspaceTabs";
import { useAuth } from "../auth/AuthContext";
import { InventoryAndQualityPage } from "../inventory/InventoryAndQualityPage";
import { ProductionAndMachinesPage } from "../production/ProductionAndMachinesPage";
import { PurchasingPage } from "../purchasing/PurchasingPage";

export function OperacaoWorkspace() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"production" | "inventory" | "purchasing">("production");

  return (
    <div>
      <WorkspaceTabs
        active={tab}
        onChange={setTab}
        tabs={[
          {
            id: "production",
            label: "Produção & Máquinas",
            visible: hasPermission("production:read"),
          },
          {
            id: "inventory",
            label: "Estoque & Perdas",
            visible: hasPermission("inventory:read"),
          },
          {
            id: "purchasing",
            label: "Compras & Fornecedores",
            visible: hasPermission("purchasing:read"),
          },
        ]}
      />
      {tab === "production" && <ProductionAndMachinesPage />}
      {tab === "inventory" && <InventoryAndQualityPage />}
      {tab === "purchasing" && <PurchasingPage />}
    </div>
  );
}
