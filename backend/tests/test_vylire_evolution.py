from datetime import date, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient


def _auth_headers(client: TestClient) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "full_name": "Kaio Vylire",
            "email": "kaio@vylire.com.br",
            "password": "SenhaForte!2026",
            "company_name": "Gelo Vylire LTDA",
        },
    )
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_sales_payment_statuses_filters_and_history(client: TestClient) -> None:
    headers = _auth_headers(client)
    products = client.get("/api/v1/catalog/products", headers=headers).json()
    p5 = next(p for p in products if p["sku"] == "GELO-5KG")
    p10 = next(p for p in products if p["sku"] == "GELO-10KG")

    # Garante estoque proprio suficiente para 5kg e 10kg
    mach = client.post(
        "/api/v1/production/machines",
        headers=headers,
        json={"name": "Maquina Teste", "nominal_capacity_kg_day": "2000.00"},
    ).json()
    for prod in (p5, p10):
        resp_batch = client.post(
            "/api/v1/production/batches",
            headers=headers,
            json={
                "machine_id": mach["id"],
                "product_id": prod["id"],
                "produced_quantity": "100.000",
                "approved_quantity": "100.000",
                "lost_quantity": "4.000",
                "unit_estimated_cost": "2.5000",
                "consumptions": [],
            },
        )
        assert resp_batch.status_code == 201, resp_batch.text

    c1 = client.post(
        "/api/v1/crm/customers",
        headers=headers,
        json={"name": "Mercado Bom Preco", "customer_type": "mercado"},
    ).json()
    c2 = client.post(
        "/api/v1/crm/customers",
        headers=headers,
        json={"name": "Bar do Centro", "customer_type": "bar_restaurante"},
    ).json()

    # 1. Pedido PAGO (a vista pago imediatamente)
    o_paid = client.post(
        "/api/v1/sales/orders",
        headers={**headers, "Idempotency-Key": "vylire-paid-1"},
        json={
            "customer_id": c1["id"],
            "sale_type": "varejo",
            "delivery_mode": "pickup",
            "payment_condition": "a_vista",
            "payment_method": "pix",
            "paid_now": True,
            "items": [
                {"product_id": p5["id"], "origin_type": "own_production", "quantity": "5.000"}
            ],
        },
    ).json()
    assert o_paid["payment_status"] == "pago"
    assert Decimal(o_paid["remaining_amount"]) == Decimal("0.00")

    # 2. Pedido PENDENTE (a prazo vencimento futuro)
    future_due = (date.today() + timedelta(days=10)).isoformat()
    o_pending = client.post(
        "/api/v1/sales/orders",
        headers={**headers, "Idempotency-Key": "vylire-pending-1"},
        json={
            "customer_id": c2["id"],
            "sale_type": "atacado",
            "delivery_mode": "delivery",
            "payment_condition": "a_prazo",
            "payment_method": "boleto",
            "due_date": future_due,
            "paid_now": False,
            "items": [
                {"product_id": p10["id"], "origin_type": "own_production", "quantity": "12.000"}
            ],
        },
    ).json()
    assert o_pending["payment_status"] == "pendente"

    # 3. Pedido ATRASADO (a prazo vencimento passado)
    past_due = (date.today() - timedelta(days=3)).isoformat()
    o_overdue = client.post(
        "/api/v1/sales/orders",
        headers={**headers, "Idempotency-Key": "vylire-overdue-1"},
        json={
            "customer_id": c1["id"],
            "sale_type": "atacado",
            "delivery_mode": "delivery",
            "payment_condition": "a_prazo",
            "payment_method": "dinheiro",
            "due_date": past_due,
            "paid_now": False,
            "items": [
                {"product_id": p5["id"], "origin_type": "own_production", "quantity": "8.000"}
            ],
        },
    ).json()
    assert o_overdue["payment_status"] == "atrasado"

    # 4. Baixa parcial transforma pedido em PARCIAL
    accounts = client.get("/api/v1/finance/accounts", headers=headers).json()
    caixa = next(a for a in accounts if a["account_type"] == "caixa_fisico")
    recs = client.get("/api/v1/finance/receivables", headers=headers).json()
    rec_pending = next(r for r in recs if r["order_id"] == o_pending["id"])
    settle = client.post(
        f"/api/v1/finance/receivables/{rec_pending['id']}/settle",
        headers=headers,
        json={"account_id": caixa["id"], "amount": "10.00", "payment_method": "pix"},
    )
    assert settle.status_code == 200

    # 5. Pedido CANCELADO
    o_cancel_created = client.post(
        "/api/v1/sales/orders",
        headers={**headers, "Idempotency-Key": "vylire-cancel-1"},
        json={
            "customer_id": c2["id"],
            "sale_type": "varejo",
            "delivery_mode": "pickup",
            "payment_condition": "a_vista",
            "payment_method": "pix",
            "paid_now": False,
            "items": [
                {"product_id": p5["id"], "origin_type": "own_production", "quantity": "2.000"}
            ],
        },
    ).json()
    cancel_resp = client.post(
        f"/api/v1/sales/orders/{o_cancel_created['id']}/cancel",
        headers=headers,
        json={"reason": "Erro de lançamento"},
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["payment_status"] == "cancelado"

    # Testa filtros combinados
    all_paid = client.get("/api/v1/sales/orders?payment_status=pago", headers=headers).json()
    assert [o["id"] for o in all_paid] == [o_paid["id"]]

    all_parcial = client.get("/api/v1/sales/orders?payment_status=parcial", headers=headers).json()
    assert [o["id"] for o in all_parcial] == [o_pending["id"]]

    all_overdue = client.get("/api/v1/sales/orders?payment_status=atrasado", headers=headers).json()
    assert [o["id"] for o in all_overdue] == [o_overdue["id"]]

    by_prod10_qty = client.get(
        f"/api/v1/sales/orders?product_id={p10['id']}&min_qty=10",
        headers=headers,
    ).json()
    assert [o["id"] for o in by_prod10_qty] == [o_pending["id"]]

    by_search = client.get(
        f"/api/v1/sales/orders?search={o_overdue['order_number']}",
        headers=headers,
    ).json()
    assert [o["id"] for o in by_search] == [o_overdue["id"]]

    # Avanca status operacional e consulta historico do pedido
    upd = client.patch(
        f"/api/v1/sales/orders/{o_paid['id']}/status",
        headers=headers,
        json={"status": "confirmado"},
    )
    assert upd.status_code == 200
    hist = client.get(f"/api/v1/sales/orders/{o_paid['id']}/history", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()) >= 2

    # Mover pedido delivery no Kanban sincroniza automaticamente a Entrega em Logística
    for step in ("em_preparacao", "saiu_entrega", "entregue"):
        resp_step = client.patch(
            f"/api/v1/sales/orders/{o_pending['id']}/status",
            headers=headers,
            json={"status": step},
        )
        assert resp_step.status_code == 200
        assert resp_step.json()["delivery_status"] == step
    delivs = client.get("/api/v1/logistics/deliveries", headers=headers).json()
    deliv_pending = next(d for d in delivs if d["order_id"] == o_pending["id"])
    assert deliv_pending["status"] == "entregue"
    assert deliv_pending["delivered_at"] is not None


def test_dashboard_capex_opex_series_and_calendar(client: TestClient) -> None:
    headers = _auth_headers(client)
    today = date.today()

    # Cria CAPEX e OPEX distintos + meta de perda
    cap = client.post(
        "/api/v1/investments/capex",
        headers=headers,
        json={"description": "Freezer Exposição", "amount": "5500.00"},
    )
    assert cap.status_code == 201

    pay = client.post(
        "/api/v1/finance/payables",
        headers=headers,
        json={
            "beneficiary_name": "Energia Local",
            "description": "Conta de Energia",
            "cost_center": "Produção",
            "due_date": today.isoformat(),
            "original_amount": "850.00",
        },
    )
    assert pay.status_code == 201

    goal = client.post(
        "/api/v1/goals",
        headers=headers,
        json={
            "title": "Meta Faturamento Mês",
            "metric_key": "revenue",
            "target_value": "15000.00",
            "unit": "BRL",
            "period_start": today.replace(day=1).isoformat(),
            "period_end": (today + timedelta(days=15)).isoformat(),
        },
    )
    assert goal.status_code == 201

    dash_resp = client.get(
        f"/api/v1/reports/dashboard?start_date={today.replace(day=1).isoformat()}&end_date={today.isoformat()}",
        headers=headers,
    )
    assert dash_resp.status_code == 200, dash_resp.text
    dash = dash_resp.json()
    assert Decimal(dash["capex_period"]) == Decimal("5500.00")
    assert dash["capex_count_period"] == 1
    assert Decimal(dash["opex_period"]) == Decimal("850.00")
    assert len(dash["daily_sales_series"]) >= 1
    assert len(dash["expenses_series"]) >= 1

    # Drill-downs CAPEX, OPEX e losses
    assert len(client.get("/api/v1/reports/drilldown/capex", headers=headers).json()) == 1
    assert len(client.get("/api/v1/reports/drilldown/opex", headers=headers).json()) == 1

    # Calendario mensal e resumo diario
    cal_resp = client.get(
        f"/api/v1/reports/calendar-month?year={today.year}&month={today.month}",
        headers=headers,
    )
    assert cal_resp.status_code == 200
    markers = cal_resp.json()
    today_marker = next(m for m in markers if m["date_iso"] == today.isoformat())
    assert today_marker["expenses_count"] == 1

    day_resp = client.get(
        f"/api/v1/reports/day-summary?target_date={today.isoformat()}",
        headers=headers,
    )
    assert day_resp.status_code == 200
    assert day_resp.json()["target_date"] == today.isoformat()
