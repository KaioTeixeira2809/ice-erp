from datetime import date, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient


def _auth_headers(client: TestClient) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "full_name": "Kaio Proprietário",
            "email": "kaio@gelocristal.com.br",
            "password": "SenhaForte!2026",
            "company_name": "Gelo Cristal LTDA",
        },
    )
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_full_cross_module_ice_lifecycle(client: TestClient) -> None:
    headers = _auth_headers(client)

    # 1. Verifica produtos iniciais (5 kg, 10 kg e embalagens)
    products = client.get("/api/v1/catalog/products", headers=headers).json()
    p5 = next(p for p in products if p["sku"] == "GELO-5KG")
    emb5 = next(p for p in products if p["sku"] == "EMB-5KG")

    # 2. Cadastra máquina e registra lote de produção própria (100 aprovados, 5 perdidos)
    mach = client.post(
        "/api/v1/production/machines",
        headers=headers,
        json={"name": "Máquina Everest 01", "nominal_capacity_kg_day": "1000.00"},
    )
    assert mach.status_code == 201
    batch = client.post(
        "/api/v1/production/batches",
        headers=headers,
        json={
            "machine_id": mach.json()["id"],
            "product_id": p5["id"],
            "produced_quantity": "105.000",
            "approved_quantity": "100.000",
            "lost_quantity": "5.000",
            "unit_estimated_cost": "2.4000",
            "consumptions": [{"supply_product_id": emb5["id"], "quantity": "105.000"}],
        },
    )
    assert batch.status_code == 201, batch.text

    # Verifica entrada no estoque como produção própria e perda registrada em Qualidade
    balances = client.get("/api/v1/inventory/balances", headers=headers).json()
    own_5 = next(
        b for b in balances if b["product_id"] == p5["id"] and b["origin_type"] == "own_production"
    )
    assert Decimal(own_5["quantity_on_hand"]) == Decimal("100.000")

    occs = client.get("/api/v1/quality/occurrences", headers=headers).json()
    assert len(occs) == 1
    assert occs[0]["occurrence_type"] == "perda_producao"

    # 3. Fornecedor e Compra de gelo de terceiros (revenda) recebida imediatamente
    sup = client.post(
        "/api/v1/purchasing/suppliers",
        headers=headers,
        json={"name": "Gelo Parceiro Sul", "lead_time_days": 2},
    )
    assert sup.status_code == 201
    pur = client.post(
        "/api/v1/purchasing/purchases",
        headers=headers,
        json={
            "supplier_id": sup.json()["id"],
            "freight_amount": "20.00",
            "receive_immediately": True,
            "items": [
                {
                    "product_id": p5["id"],
                    "quantity": "40.000",
                    "unit_cost": "3.0000",
                    "origin_type": "third_party",
                }
            ],
        },
    )
    assert pur.status_code == 201, pur.text

    # Estoque de revenda preservado separadamente (custo unitário = 3.00 + 20/40 = 3.50)
    balances_after_buy = client.get("/api/v1/inventory/balances", headers=headers).json()
    rev_5 = next(
        b
        for b in balances_after_buy
        if b["product_id"] == p5["id"] and b["origin_type"] == "third_party"
    )
    assert Decimal(rev_5["quantity_on_hand"]) == Decimal("40.000")
    assert Decimal(rev_5["avg_unit_cost"]) == Decimal("3.5000")

    # Compra gerou conta a pagar em aberto sem mexer no caixa
    cashflow_before_pay = client.get("/api/v1/finance/cashflow-summary", headers=headers).json()
    assert Decimal(cashflow_before_pay["open_payables"]) == Decimal("140.00")
    assert Decimal(cashflow_before_pay["total_available_balance"]) == Decimal("0.00")

    # 4. Cliente e Preço negociado + Venda a prazo para entrega
    cust = client.post(
        "/api/v1/crm/customers",
        headers=headers,
        json={
            "name": "Bar do Zé",
            "customer_type": "bar_restaurante",
            "address": "Rua das Flores, 120",
            "neighborhood": "Centro",
        },
    )
    assert cust.status_code == 201
    client.post(
        "/api/v1/catalog/custom-prices",
        headers=headers,
        json={
            "customer_id": cust.json()["id"],
            "product_id": p5["id"],
            "sale_type": "atacado",
            "unit_price": "7.00",
        },
    )

    order = client.post(
        "/api/v1/sales/orders",
        headers={**headers, "Idempotency-Key": "sale-bar-ze-1"},
        json={
            "customer_id": cust.json()["id"],
            "sale_type": "atacado",
            "channel": "whatsapp",
            "delivery_mode": "delivery",
            "payment_condition": "a_prazo",
            "paid_now": False,
            "items": [
                {
                    "product_id": p5["id"],
                    "origin_type": "own_production",
                    "quantity": "20.000",
                }
            ],
        },
    )
    assert order.status_code == 201, order.text
    order_data = order.json()
    assert Decimal(order_data["total_amount"]) == Decimal("140.00")
    assert order_data["stock_state"] == "reserved"

    # Reenvio idempotente não cria segundo pedido
    order_replay = client.post(
        "/api/v1/sales/orders",
        headers={**headers, "Idempotency-Key": "sale-bar-ze-1"},
        json={
            "customer_id": cust.json()["id"],
            "sale_type": "atacado",
            "channel": "whatsapp",
            "delivery_mode": "delivery",
            "payment_condition": "a_prazo",
            "paid_now": False,
            "items": [
                {
                    "product_id": p5["id"],
                    "origin_type": "own_production",
                    "quantity": "20.000",
                }
            ],
        },
    )
    assert order_replay.status_code == 201
    assert order_replay.json()["id"] == order_data["id"]

    # Venda a prazo NÃO entra no caixa realizado antes da baixa!
    cash_after_credit_sale = client.get("/api/v1/finance/cashflow-summary", headers=headers).json()
    assert Decimal(cash_after_credit_sale["total_available_balance"]) == Decimal("0.00")
    assert Decimal(cash_after_credit_sale["open_receivables"]) == Decimal("140.00")

    # 5. Logística: saída para entrega baixa estoque físico reservado e conclui entrega
    deliveries = client.get("/api/v1/logistics/deliveries", headers=headers).json()
    deliv_id = deliveries[0]["id"]
    disp = client.patch(
        f"/api/v1/logistics/deliveries/{deliv_id}",
        headers=headers,
        json={"status": "saiu_entrega"},
    )
    assert disp.status_code == 200
    done = client.patch(
        f"/api/v1/logistics/deliveries/{deliv_id}",
        headers=headers,
        json={"status": "entregue"},
    )
    assert done.status_code == 200

    balances_after_deliv = client.get("/api/v1/inventory/balances", headers=headers).json()
    own_5_after = next(
        b
        for b in balances_after_deliv
        if b["product_id"] == p5["id"] and b["origin_type"] == "own_production"
    )
    assert Decimal(own_5_after["quantity_on_hand"]) == Decimal("80.000")
    assert Decimal(own_5_after["quantity_reserved"]) == Decimal("0.000")

    # 6. Baixa parcial de R$ 100,00 no Contas a Receber atualiza saldo da conta Caixa Físico
    accounts = client.get("/api/v1/finance/accounts", headers=headers).json()
    caixa = next(a for a in accounts if a["account_type"] == "caixa_fisico")
    recs = client.get("/api/v1/finance/receivables", headers=headers).json()
    settle = client.post(
        f"/api/v1/finance/receivables/{recs[0]['id']}/settle",
        headers=headers,
        json={"account_id": caixa["id"], "amount": "100.00", "payment_method": "pix"},
    )
    assert settle.status_code == 200
    assert settle.json()["status"] == "parcial"
    assert Decimal(settle.json()["remaining_amount"]) == Decimal("40.00")

    cash_after_settle = client.get("/api/v1/finance/cashflow-summary", headers=headers).json()
    assert Decimal(cash_after_settle["total_available_balance"]) == Decimal("100.00")
    assert Decimal(cash_after_settle["open_receivables"]) == Decimal("40.00")

    # 7. CAPEX R$ 30.000 e ROI/Payback + Metas + Inteligência + Dashboard + Exportação Excel
    cap = client.post(
        "/api/v1/investments/capex",
        headers=headers,
        json={"description": "Investimento Inicial Máquinas", "amount": "30000.00"},
    )
    assert cap.status_code == 201
    strat = client.get("/api/v1/investments/strategic-summary", headers=headers).json()
    assert Decimal(strat["total_capex"]) == Decimal("30000.00")
    assert Decimal(strat["remaining_to_recover"]) == Decimal("29900.00")

    today = date.today()
    goal = client.post(
        "/api/v1/goals",
        headers=headers,
        json={
            "title": "Faturamento Mensal",
            "metric_key": "revenue",
            "target_value": "3000.00",
            "unit": "BRL",
            "period_start": today.replace(day=1).isoformat(),
            "period_end": (today + timedelta(days=20)).isoformat(),
        },
    )
    assert goal.status_code == 201

    dash = client.get("/api/v1/reports/dashboard", headers=headers)
    assert dash.status_code == 200
    assert Decimal(dash.json()["revenue_period"]) == Decimal("140.00")

    drill = client.get("/api/v1/reports/drilldown/sales", headers=headers)
    assert drill.status_code == 200
    assert len(drill.json()) == 1

    xlsx = client.get("/api/v1/reports/export/sales?fmt=xlsx", headers=headers)
    assert xlsx.status_code == 200
    assert xlsx.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )

    insights = client.get("/api/v1/operations/intelligence-insights", headers=headers)
    assert insights.status_code == 200

    # 8. Cancelamento do pedido devolve os 20 sacos ao estoque próprio
    cancel = client.post(
        f"/api/v1/sales/orders/{order_data['id']}/cancel",
        headers=headers,
        json={"reason": "Cliente desistiu do pedido"},
    )
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "cancelado"
    assert cancel.json()["stock_state"] == "reversed"

    balances_reverted = client.get("/api/v1/inventory/balances", headers=headers).json()
    own_5_final = next(
        b
        for b in balances_reverted
        if b["product_id"] == p5["id"] and b["origin_type"] == "own_production"
    )
    assert Decimal(own_5_final["quantity_on_hand"]) == Decimal("100.000")
