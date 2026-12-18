import { useState } from "react";

import { WorkspaceTabs } from "../../components/WorkspaceTabs";
import { useAuth } from "../auth/AuthContext";
import { ProductsAndPricingPage } from "../catalog/ProductsAndPricingPage";
import { CustomersPage } from "../crm/CustomersPage";
import { SalesPage } from "./SalesPage";

export function VendasWorkspace() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"orders" | "customers" | "products">("orders");

  return (
    <div>
      <WorkspaceTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "orders", label: "Pedidos & Vendas", visible: hasPermission("orders:read") },
          { id: "customers", label: "Clientes", visible: hasPermission("customers:read") },
          { id: "products", label: "Produtos & Preços", visible: hasPermission("products:read") },
        ]}
      />
      {tab === "orders" && <SalesPage />}
      {tab === "customers" && <CustomersPage />}
      {tab === "products" && <ProductsAndPricingPage />}
    </div>
  );
}
