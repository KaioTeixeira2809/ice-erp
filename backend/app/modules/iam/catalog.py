from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.iam.models import Permission, Role
from app.modules.settings.models import CompanySettings


@dataclass(frozen=True)
class PermissionSpec:
    code: str
    module: str
    description: str


PERMISSION_CATALOG: tuple[PermissionSpec, ...] = (
    # IAM & Configurações
    PermissionSpec("settings:read", "settings", "Visualizar configurações da empresa"),
    PermissionSpec(
        "settings:update", "settings", "Alterar configurações operacionais e financeiras"
    ),
    PermissionSpec("users:read", "iam", "Listar usuários e colaboradores"),
    PermissionSpec("users:manage", "iam", "Criar, editar e desativar usuários e colaboradores"),
    PermissionSpec("roles:read", "iam", "Visualizar perfis e permissões"),
    PermissionSpec("roles:manage", "iam", "Criar e editar perfis e permissões"),
    PermissionSpec("audit:read", "iam", "Consultar trilha de auditoria"),
    # Comercial & CRM
    PermissionSpec("customers:read", "crm", "Visualizar clientes e histórico"),
    PermissionSpec("customers:manage", "crm", "Cadastrar e editar clientes"),
    PermissionSpec("products:read", "catalog", "Visualizar produtos e preços"),
    PermissionSpec("products:manage", "catalog", "Cadastrar produtos e gerenciar tabelas de preço"),
    PermissionSpec("pricing:approve", "catalog", "Aprovar alterações de preço recomendadas"),
    PermissionSpec("orders:read", "sales", "Visualizar pedidos e vendas"),
    PermissionSpec("orders:create", "sales", "Registrar pedidos e vendas"),
    PermissionSpec("orders:update", "sales", "Editar pedidos conforme regras operacionais"),
    PermissionSpec("orders:cancel", "sales", "Cancelar pedidos e vendas com justificativa"),
    # Compras & Fornecedores
    PermissionSpec("suppliers:read", "purchasing", "Visualizar fornecedores"),
    PermissionSpec("suppliers:manage", "purchasing", "Cadastrar e editar fornecedores"),
    PermissionSpec("purchasing:read", "purchasing", "Visualizar pedidos de compra"),
    PermissionSpec("purchasing:manage", "purchasing", "Registrar e receber compras"),
    # Produção & Máquinas
    PermissionSpec("production:read", "production", "Visualizar produção e lotes"),
    PermissionSpec("production:manage", "production", "Registrar lotes e planejar produção"),
    PermissionSpec("machines:read", "production", "Visualizar máquinas e manutenções"),
    PermissionSpec("machines:manage", "production", "Gerenciar máquinas, parâmetros e manutenções"),
    # Estoque & Qualidade
    PermissionSpec("inventory:read", "inventory", "Consultar saldos e movimentações de estoque"),
    PermissionSpec(
        "inventory:adjust", "inventory", "Realizar inventário físico e ajustes autorizados"
    ),
    PermissionSpec(
        "inventory:allow_negative_override",
        "inventory",
        "Autorizar exceção controlada para saldo negativo temporário",
    ),
    PermissionSpec("quality:read", "quality", "Visualizar ocorrências e perdas"),
    PermissionSpec("quality:manage", "quality", "Registrar e tratar ocorrências e perdas"),
    # Logística & Veículos
    PermissionSpec("deliveries:read", "logistics", "Visualizar entregas e rotas"),
    PermissionSpec(
        "deliveries:manage",
        "logistics",
        "Atualizar status, horários e comprovantes de entrega",
    ),
    PermissionSpec("vehicles:read", "logistics", "Visualizar veículos e despesas de frota"),
    PermissionSpec(
        "vehicles:manage", "logistics", "Gerenciar veículos, abastecimentos e manutenções"
    ),
    # Financeiro, Custos, CAPEX & Gestão
    PermissionSpec("finance:read", "finance", "Consultar contas a pagar, receber e fluxo de caixa"),
    PermissionSpec("finance:manage", "finance", "Lançar e baixar contas financeiras"),
    PermissionSpec("costing:read", "costing", "Consultar custos e rentabilidade"),
    PermissionSpec("costing:manage", "costing", "Configurar rateios e parâmetros de custeio"),
    PermissionSpec("investments:read", "investments", "Visualizar CAPEX, OPEX, ROI e Payback"),
    PermissionSpec("investments:manage", "investments", "Registrar investimentos CAPEX"),
    PermissionSpec("goals:read", "goals", "Visualizar metas e faróis"),
    PermissionSpec("goals:manage", "goals", "Criar, aceitar e editar metas"),
    PermissionSpec("reports:read", "reports", "Visualizar e exportar relatórios gerenciais"),
    PermissionSpec(
        "intelligence:read",
        "intelligence",
        "Acessar Central de Inteligência e Planejamento",
    ),
)

DEFAULT_ROLES: dict[str, tuple[str, str, tuple[str, ...]]] = {
    "admin": (
        "Administrador / Proprietário",
        "Acesso completo a todos os módulos, aprovações, financeiro, investimentos e segurança.",
        tuple(p.code for p in PERMISSION_CATALOG),
    ),
    "comercial": (
        "Comercial",
        "Acesso a clientes, produtos, vendas, pedidos, histórico comercial e entregas.",
        (
            "customers:read",
            "customers:manage",
            "products:read",
            "orders:read",
            "orders:create",
            "orders:update",
            "deliveries:read",
            "inventory:read",
            "goals:read",
        ),
    ),
    "producao": (
        "Produção",
        "Acesso a produção, máquinas, insumos, estoque produtivo e ocorrências.",
        (
            "products:read",
            "production:read",
            "production:manage",
            "machines:read",
            "machines:manage",
            "inventory:read",
            "quality:read",
            "quality:manage",
            "goals:read",
        ),
    ),
    "logistica": (
        "Logística",
        "Acesso a pedidos para entrega, veículos, status e horários de entrega.",
        (
            "orders:read",
            "customers:read",
            "deliveries:read",
            "deliveries:manage",
            "vehicles:read",
            "vehicles:manage",
            "quality:read",
            "quality:manage",
            "goals:read",
        ),
    ),
}


def seed_iam_and_settings(db: Session) -> None:
    """Garante de forma idempotente permissões, perfis padrão e configurações da empresa."""
    existing_perms = {
        perm.code: perm
        for perm in db.scalars(select(Permission)).all()
    }
    for spec in PERMISSION_CATALOG:
        if spec.code not in existing_perms:
            perm = Permission(code=spec.code, module=spec.module, description=spec.description)
            db.add(perm)
            existing_perms[spec.code] = perm
    db.flush()

    existing_roles = {
        role.slug: role
        for role in db.scalars(select(Role)).all()
    }
    for slug, (name, description, perm_codes) in DEFAULT_ROLES.items():
        if slug not in existing_roles:
            role = Role(
                slug=slug,
                name=name,
                description=description,
                is_system=True,
                is_active=True,
                permissions=[existing_perms[code] for code in perm_codes],
            )
            db.add(role)
        elif slug == "admin":
            # Mantém perfil admin sincronizado com novas permissões futuras
            admin_role = existing_roles["admin"]
            current_codes = {p.code for p in admin_role.permissions}
            missing = [existing_perms[c] for c in perm_codes if c not in current_codes]
            if missing:
                admin_role.permissions.extend(missing)

    if db.scalar(select(CompanySettings).where(CompanySettings.singleton_key == "default")) is None:
        db.add(CompanySettings(singleton_key="default"))

    db.commit()
