from datetime import date
from decimal import Decimal

from fastapi.testclient import TestClient


def _admin_headers(client: TestClient) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "full_name": "Kaio Admin",
            "email": "admin@gelocristal.com.br",
            "password": "SenhaForte!2026",
        },
    )
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_portal_b2b_isolation_and_pricing(client: TestClient) -> None:
    headers = _admin_headers(client)

    # Cria cliente distribuidor e habilita acesso ao portal externo
    cust = client.post(
        "/api/v1/crm/customers",
        headers=headers,
        json={
            "name": "Distribuidora Norte",
            "customer_type": "distribuidor",
            "address": "Av. Brasil, 500",
            "neighborhood": "Norte",
        },
    ).json()

    enable = client.post(
        f"/api/v1/portal/admin/enable-customer/{cust['id']}",
        headers=headers,
        json={"email": "compras@norte.com.br", "password": "Portal!Senha2026"},
    )
    assert enable.status_code == 201

    # Login no portal
    plogin = client.post(
        "/api/v1/portal/login",
        json={"email": "compras@norte.com.br", "password": "Portal!Senha2026"},
    )
    assert plogin.status_code == 200
    p_headers = {"Authorization": f"Bearer {plogin.json()['access_token']}"}

    # Escopo externo NÃO pode acessar endpoints internos (403)
    assert client.get("/api/v1/finance/accounts", headers=p_headers).status_code == 403
    assert client.get("/api/v1/iam/users", headers=p_headers).status_code == 403

    # Catálogo aplica tabela Distribuidor (R$ 5.50 para GELO-5KG)
    catalog = client.get("/api/v1/portal/catalog", headers=p_headers).json()
    p5 = next(p for p in catalog if p["sku"] == "GELO-5KG")
    assert Decimal(p5["effective_price"]) == Decimal("5.50")
    assert p5["price_tier_label"] == "Tabela Distribuidor"

    # Cliente faz pedido pelo portal
    porder = client.post(
        "/api/v1/portal/orders",
        headers=p_headers,
        json={
            "delivery_mode": "delivery",
            "items": [{"product_id": p5["id"], "quantity": "10"}],
        },
    )
    assert porder.status_code == 201
    assert Decimal(porder.json()["total_amount"]) == Decimal("55.00")
    assert porder.json()["status"] == "aguardando_confirmacao"

    # Rota agrupada exibe entrega na região Norte
    routes = client.get("/api/v1/logistics/routes-grouped", headers=headers).json()
    assert routes[0]["region"] == "Norte"
    assert routes[0]["count"] == 1


def test_spreadsheet_import_reconciliation_abc_and_assistant(client: TestClient) -> None:
    headers = _admin_headers(client)

    # 1. Importação CSV com 1 linha válida e 1 linha inválida
    csv_bytes = (
        b"nome;tipo;whatsapp;bairro\n"
        b"Mercado Sol;mercado_mercearia;11988887777;Centro\n"
        b";consumidor_final;;\n"
    )
    prev = client.post(
        "/api/v1/automation/import/preview",
        headers=headers,
        data={"target": "customers"},
        files={"file": ("clientes.csv", csv_bytes, "text/csv")},
    )
    assert prev.status_code == 200
    prev_data = prev.json()
    assert prev_data["valid_rows"] == 1
    assert prev_data["invalid_rows"] == 1

    valid_rows = [r["data"] for r in prev_data["rows"] if r["valid"]]
    commit = client.post(
        "/api/v1/automation/import/commit",
        headers=headers,
        json={"target": "customers", "rows": valid_rows},
    )
    assert commit.status_code == 201
    assert commit.json()["created"] == 1

    # 2. Conciliação bancária CSV (tarifa bancária pendente -> commit)
    today_iso = date.today().isoformat()
    stmt_csv = f"data;descricao;valor\n{today_iso};Tarifa Bancaria;-12.50\n".encode()
    parsed = client.post(
        "/api/v1/automation/reconciliation/parse",
        headers=headers,
        files={"file": ("extrato.csv", stmt_csv, "text/csv")},
    )
    assert parsed.status_code == 200
    line = parsed.json()[0]
    assert line["status"] == "pendente"
    assert line["direction"] == "outflow"

    accounts = client.get("/api/v1/finance/accounts", headers=headers).json()
    bank = next(a for a in accounts if a["account_type"] == "banco")
    rec_commit = client.post(
        "/api/v1/automation/reconciliation/commit",
        headers=headers,
        json={
            "account_id": bank["id"],
            "tx_date": line["tx_date"],
            "description": line["description"],
            "amount": line["amount"],
            "direction": line["direction"],
        },
    )
    assert rec_commit.status_code == 201
    assert Decimal(rec_commit.json()["new_balance"]) == Decimal("-12.50")

    # 3. Análises avançadas ABC + Assistente Read-Only
    abc = client.get("/api/v1/reports/advanced-analytics", headers=headers)
    assert abc.status_code == 200
    assert "abc_customers" in abc.json()

    ans = client.post(
        "/api/v1/operations/ask-assistant",
        headers=headers,
        json={"question": "Qual o resumo operacional e custo?"},
    )
    assert ans.status_code == 200
    assert ans.json()["mode"] == "deterministic_read_only"


def test_demo_seed_is_idempotent_and_populates_dashboard(client: TestClient) -> None:
    headers = _admin_headers(client)

    first = client.post("/api/v1/settings/seed-demo", headers=headers)
    assert first.status_code == 200
    assert first.json()["status"] == "seeded"
    assert first.json()["orders_created"] == 7

    second = client.post("/api/v1/settings/seed-demo", headers=headers)
    assert second.status_code == 200
    assert second.json()["status"] == "already_populated"

    dash = client.get("/api/v1/reports/dashboard", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["orders_count"] == 7
    assert Decimal(dash.json()["total_capex"]) == Decimal("30000.00")
