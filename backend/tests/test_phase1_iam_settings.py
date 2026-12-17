import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.idempotency import (
    compute_request_hash,
    get_idempotent_response,
    save_idempotent_response,
)


def _bootstrap_admin(client: TestClient) -> dict:
    resp = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "full_name": "Kaio Proprietário",
            "email": "admin@gelo.com.br",
            "password": "SenhaForte!2026",
            "company_name": "Gelo Cristal LTDA",
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_healthcheck(client: TestClient) -> None:
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_bootstrap_and_prevent_duplicate(client: TestClient) -> None:
    status_before = client.get("/api/v1/auth/bootstrap-status")
    assert status_before.status_code == 200
    assert status_before.json() == {"needs_bootstrap": True}

    boot = _bootstrap_admin(client)
    assert boot["user"]["email"] == "admin@gelo.com.br"
    assert boot["user"]["is_superuser"] is True
    assert "orders:create" in boot["user"]["permissions"]

    status_after = client.get("/api/v1/auth/bootstrap-status")
    assert status_after.json() == {"needs_bootstrap": False}

    duplicate = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "full_name": "Outro Admin",
            "email": "outro@gelo.com.br",
            "password": "SenhaForte!2026",
        },
    )
    assert duplicate.status_code == 409


def test_login_lockout_and_refresh_rotation(client: TestClient) -> None:
    _bootstrap_admin(client)

    # 5 tentativas incorretas disparam bloqueio temporário (423)
    for idx in range(5):
        bad = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@gelo.com.br", "password": "errada"},
        )
        assert bad.status_code == 401, f"Tentativa {idx + 1} deveria retornar 401"

    locked = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@gelo.com.br", "password": "SenhaForte!2026"},
    )
    assert locked.status_code == 423


def test_refresh_token_rotation_and_logout(client: TestClient) -> None:
    _bootstrap_admin(client)
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@gelo.com.br", "password": "SenhaForte!2026"},
    )
    assert login.status_code == 200
    old_cookie = login.cookies.get("ice_refresh_token")
    assert old_cookie

    refreshed = client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200
    new_cookie = refreshed.cookies.get("ice_refresh_token")
    assert new_cookie and new_cookie != old_cookie

    # Tentativa de reutilizar o refresh token antigo rotacionado deve falhar
    client.cookies.set("ice_refresh_token", old_cookie)
    reused = client.post("/api/v1/auth/refresh")
    assert reused.status_code == 401

    # Restaura o cookie válido e faz logout
    client.cookies.set("ice_refresh_token", new_cookie)
    out = client.post("/api/v1/auth/logout")
    assert out.status_code == 204
    after_logout = client.post("/api/v1/auth/refresh")
    assert after_logout.status_code == 401


def test_dynamic_rbac_user_creation_and_deactivation(client: TestClient) -> None:
    boot = _bootstrap_admin(client)
    admin_headers = {"Authorization": f"Bearer {boot['access_token']}"}

    # Cria perfil customizado somente com leitura de pedidos e criação de pedidos
    role_resp = client.post(
        "/api/v1/iam/roles",
        headers=admin_headers,
        json={
            "slug": "operador_balcao",
            "name": "Operador de Balcão",
            "permission_codes": ["orders:read", "orders:create"],
        },
    )
    assert role_resp.status_code == 201, role_resp.text
    role_id = role_resp.json()["id"]

    # Cria usuário vinculado a esse perfil + colaborador automático
    user_resp = client.post(
        "/api/v1/iam/users",
        headers=admin_headers,
        json={
            "full_name": "Carlos Balcão",
            "email": "carlos@gelo.com.br",
            "password": "Carlos!Senha2026",
            "role_ids": [role_id],
            "job_title": "Atendente",
        },
    )
    assert user_resp.status_code == 201, user_resp.text
    carlos_id = user_resp.json()["id"]

    # Verifica colaborador criado automaticamente
    emp_resp = client.get("/api/v1/iam/employees", headers=admin_headers)
    assert emp_resp.status_code == 200
    assert any(e["full_name"] == "Carlos Balcão" for e in emp_resp.json())

    # Faz login como Carlos
    carlos_login = client.post(
        "/api/v1/auth/login",
        json={"email": "carlos@gelo.com.br", "password": "Carlos!Senha2026"},
    )
    assert carlos_login.status_code == 200
    carlos_headers = {"Authorization": f"Bearer {carlos_login.json()['access_token']}"}

    # Carlos não pode alterar configurações da empresa (403)
    denied = client.patch(
        "/api/v1/settings",
        headers=carlos_headers,
        json={"stock_deduction_trigger": "on_confirmation"},
    )
    assert denied.status_code == 403

    # Admin concede settings:read e settings:update ao perfil customizado
    patch_role = client.patch(
        f"/api/v1/iam/roles/{role_id}",
        headers=admin_headers,
        json={
            "permission_codes": [
                "orders:read",
                "orders:create",
                "settings:read",
                "settings:update",
            ]
        },
    )
    assert patch_role.status_code == 200

    # Agora Carlos consegue atualizar configurações da empresa
    allowed = client.patch(
        "/api/v1/settings",
        headers=carlos_headers,
        json={"stock_deduction_trigger": "on_confirmation"},
    )
    assert allowed.status_code == 200
    assert allowed.json()["stock_deduction_trigger"] == "on_confirmation"

    # Admin desativa Carlos -> refresh token revogado e acesso bloqueado
    deactivate = client.patch(
        f"/api/v1/iam/users/{carlos_id}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deactivate.status_code == 200
    assert deactivate.json()["is_active"] is False

    blocked_me = client.get("/api/v1/auth/me", headers=carlos_headers)
    assert blocked_me.status_code == 401


def test_audit_log_records_changes(client: TestClient) -> None:
    boot = _bootstrap_admin(client)
    headers = {"Authorization": f"Bearer {boot['access_token']}"}

    patch = client.patch(
        "/api/v1/settings",
        headers=headers,
        json={
            "company_name": "Gelo Cristal Premium",
            "allow_negative_stock_with_override": False,
        },
    )
    assert patch.status_code == 200
    assert patch.json()["company_name"] == "Gelo Cristal Premium"
    assert patch.json()["allow_negative_stock_with_override"] is False

    logs = client.get("/api/v1/iam/audit-logs?entity_type=company_settings", headers=headers)
    assert logs.status_code == 200
    entries = logs.json()
    assert len(entries) >= 1
    assert entries[0]["old_values"]["company_name"] == "Gelo Cristal LTDA"
    assert entries[0]["new_values"]["company_name"] == "Gelo Cristal Premium"


def test_idempotency_prevents_duplicate_and_detects_conflict(db_session: Session) -> None:
    payload_a = {"product": "5kg", "qty": 10}
    hash_a = compute_request_hash(payload_a)

    assert (
        get_idempotent_response(
            db_session,
            idempotency_key="key-123",
            endpoint="/api/v1/orders",
            user_id=None,
            request_hash=hash_a,
        )
        is None
    )

    save_idempotent_response(
        db_session,
        idempotency_key="key-123",
        endpoint="/api/v1/orders",
        user_id=None,
        request_hash=hash_a,
        response_status=201,
        response_body={"order_number": 1},
    )
    db_session.commit()

    replay = get_idempotent_response(
        db_session,
        idempotency_key="key-123",
        endpoint="/api/v1/orders",
        user_id=None,
        request_hash=hash_a,
    )
    assert replay is not None
    assert replay.response_body == {"order_number": 1}

    with pytest.raises(HTTPException) as exc_info:
        get_idempotent_response(
            db_session,
            idempotency_key="key-123",
            endpoint="/api/v1/orders",
            user_id=None,
            request_hash=compute_request_hash({"product": "5kg", "qty": 99}),
        )
    assert exc_info.value.status_code == 409
