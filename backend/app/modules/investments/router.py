import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.catalog.models import Product
from app.modules.finance.models import AccountPayable, FinancialTransaction
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.inventory.models import InventoryBalance
from app.modules.investments.models import CapexInvestment, CostAllocationConfig
from app.modules.production.models import ProductionBatch
from app.modules.sales.models import Order

investments_router = APIRouter(
    prefix="/investments", tags=["Custos, Rentabilidade, CAPEX, ROI e Payback"]
)


class CapexIn(BaseModel):
    description: str = Field(min_length=2, max_length=180)
    category: str = "Maquinas e Equipamentos"
    acquired_at: date | None = None
    amount: Decimal = Field(gt=0)
    supplier_name: str | None = None
    payment_method: str = "a_vista"
    useful_life_months: int = Field(default=60, ge=1)
    notes: str | None = None


class CapexOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    description: str
    category: str
    acquired_at: date
    amount: Decimal
    supplier_name: str | None = None
    payment_method: str
    useful_life_months: int
    status: str


class AllocationConfigIn(BaseModel):
    indirect_allocation_method: str = "volume_kg"
    include_depreciation_in_cost: bool = True
    notes: str | None = None


class AllocationConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    indirect_allocation_method: str
    include_depreciation_in_cost: bool
    notes: str | None = None


class ProductProfitabilityOut(BaseModel):
    product_id: uuid.UUID
    product_name: str
    weight_kg: Decimal
    own_unit_cost: Decimal | None = None
    third_party_unit_cost: Decimal | None = None
    avg_sale_price: Decimal
    units_sold: Decimal
    revenue: Decimal
    contribution_margin: Decimal
    margin_pct: Decimal
    confidence_label: str


class FinancialStrategicOut(BaseModel):
    total_capex: Decimal
    monthly_depreciation: Decimal
    total_opex_paid: Decimal
    total_opex_committed: Decimal
    realized_inflows: Decimal
    realized_outflows: Decimal
    cumulative_net_cash_return: Decimal
    remaining_to_recover: Decimal
    recovery_pct: Decimal
    roi_pct: Decimal
    estimated_payback_months: Decimal | None = None
    payback_status: str
    fixed_costs_period: Decimal
    contribution_margin_ratio_pct: Decimal
    break_even_revenue: Decimal | None = None
    data_quality_note: str


@investments_router.get(
    "/capex",
    response_model=list[CapexOut],
    dependencies=[Depends(require_permissions("investments:read"))],
)
def list_capex(db: Session = Depends(get_db)) -> list[CapexInvestment]:
    return list(
        db.scalars(select(CapexInvestment).order_by(CapexInvestment.acquired_at.desc())).all()
    )


@investments_router.post("/capex", response_model=CapexOut, status_code=status.HTTP_201_CREATED)
def create_capex(
    payload: CapexIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("investments:manage")),
) -> CapexInvestment:
    capex = CapexInvestment(
        **payload.model_dump(exclude={"acquired_at"}),
        acquired_at=payload.acquired_at or date.today(),
    )
    db.add(capex)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="capex_investment",
        entity_id=capex.id,
        action="create",
        new_values={"description": capex.description, "amount": str(capex.amount)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(capex)
    return capex


@investments_router.get(
    "/allocation-config",
    response_model=AllocationConfigOut,
    dependencies=[Depends(require_permissions("costing:read"))],
)
def get_allocation_config(db: Session = Depends(get_db)) -> CostAllocationConfig:
    cfg = db.scalar(
        select(CostAllocationConfig).where(CostAllocationConfig.singleton_key == "default")
    )
    if cfg is None:
        cfg = CostAllocationConfig(singleton_key="default")
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


@investments_router.patch("/allocation-config", response_model=AllocationConfigOut)
def update_allocation_config(
    payload: AllocationConfigIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("costing:manage")),
) -> CostAllocationConfig:
    cfg = get_allocation_config(db)
    cfg.indirect_allocation_method = payload.indirect_allocation_method
    cfg.include_depreciation_in_cost = payload.include_depreciation_in_cost
    cfg.notes = payload.notes
    db.commit()
    db.refresh(cfg)
    return cfg


@investments_router.get(
    "/costing-profitability",
    response_model=list[ProductProfitabilityOut],
    dependencies=[Depends(require_permissions("costing:read"))],
)
def get_product_profitability(db: Session = Depends(get_db)) -> list[ProductProfitabilityOut]:
    """Compara custo próprio vs revenda e apura margem real/estimada por produto."""
    products = list(db.scalars(select(Product).where(Product.item_type == "finished_ice")).all())
    balances = list(db.scalars(select(InventoryBalance)).all())
    orders = list(db.scalars(select(Order).where(Order.status != "cancelado")).all())
    batches = list(db.scalars(select(ProductionBatch)).all())

    result: list[ProductProfitabilityOut] = []
    for prod in products:
        own_bal = [
            b for b in balances if b.product_id == prod.id and b.origin_type == "own_production"
        ]
        rev_bal = [
            b for b in balances if b.product_id == prod.id and b.origin_type == "third_party"
        ]

        own_cost = next((b.avg_unit_cost for b in own_bal if b.avg_unit_cost > 0), None)
        if own_cost is None:
            prod_batches = [
                b for b in batches if b.product_id == prod.id and b.unit_estimated_cost > 0
            ]
            if prod_batches:
                own_cost = (
                    sum((b.unit_estimated_cost for b in prod_batches), Decimal("0.0000"))
                    / len(prod_batches)
                ).quantize(Decimal("0.0001"))

        rev_cost = next((b.avg_unit_cost for b in rev_bal if b.avg_unit_cost > 0), None)

        sold_qty = Decimal("0.000")
        rev = Decimal("0.00")
        cogs = Decimal("0.00")
        confidences: set[str] = set()
        for o in orders:
            for it in o.items:
                if it.product_id == prod.id:
                    sold_qty += it.quantity
                    rev += it.subtotal
                    cogs += (it.quantity * it.unit_cost_snapshot).quantize(Decimal("0.01"))
                    confidences.add(it.cost_confidence)

        avg_price = (
            (rev / sold_qty).quantize(Decimal("0.01")) if sold_qty > 0 else prod.default_price
        )
        margin = (rev - cogs).quantize(Decimal("0.01"))
        margin_pct = (
            ((margin / rev) * Decimal("100")).quantize(Decimal("0.01"))
            if rev > 0
            else Decimal("0.00")
        )

        if not confidences:
            conf_label = "Sem vendas"
        elif confidences == {"measured"}:
            conf_label = "Apurado"
        elif "measured" in confidences:
            conf_label = "Parcial"
        else:
            conf_label = "Estimado"

        result.append(
            ProductProfitabilityOut(
                product_id=prod.id,
                product_name=prod.name,
                weight_kg=prod.weight_kg,
                own_unit_cost=own_cost,
                third_party_unit_cost=rev_cost,
                avg_sale_price=avg_price,
                units_sold=sold_qty,
                revenue=rev,
                contribution_margin=margin,
                margin_pct=margin_pct,
                confidence_label=conf_label,
            )
        )
    return result


@investments_router.get(
    "/strategic-summary",
    response_model=FinancialStrategicOut,
    dependencies=[Depends(require_permissions("investments:read"))],
)
def get_strategic_summary(db: Session = Depends(get_db)) -> FinancialStrategicOut:
    """Calcula ROI, Payback e Ponto de Equilíbrio sobre fluxo de caixa e margem reais."""
    capex_rows = list(
        db.scalars(select(CapexInvestment).where(CapexInvestment.status == "ativo")).all()
    )
    total_capex = sum((c.amount for c in capex_rows), Decimal("0.00"))
    monthly_dep = sum(
        ((c.amount / Decimal(c.useful_life_months)).quantize(Decimal("0.01")) for c in capex_rows),
        Decimal("0.00"),
    )

    txs = list(db.scalars(select(FinancialTransaction)).all())
    inflows = sum((t.amount for t in txs if t.direction == "inflow"), Decimal("0.00"))
    outflows = sum((t.amount for t in txs if t.direction == "outflow"), Decimal("0.00"))

    payables = list(
        db.scalars(select(AccountPayable).where(AccountPayable.status != "cancelada")).all()
    )
    opex_committed = sum((p.original_amount for p in payables), Decimal("0.00"))
    opex_paid = sum((p.paid_amount for p in payables), Decimal("0.00"))

    fixed_costs = sum(
        (
            p.original_amount
            for p in payables
            if p.category is not None and p.category.cost_behavior == "fixed"
        ),
        Decimal("0.00"),
    )
    cfg = get_allocation_config(db)
    if cfg.include_depreciation_in_cost:
        fixed_costs += monthly_dep

    net_cash_return = inflows - outflows
    recovered = max(Decimal("0.00"), net_cash_return)
    remaining = max(Decimal("0.00"), total_capex - recovered)
    recovery_pct = (
        min(
            Decimal("100.00"),
            ((recovered / total_capex) * Decimal("100")).quantize(Decimal("0.01")),
        )
        if total_capex > 0
        else Decimal("0.00")
    )
    roi_pct = (
        (((net_cash_return - total_capex) / total_capex) * Decimal("100")).quantize(Decimal("0.01"))
        if total_capex > 0
        else Decimal("0.00")
    )

    if total_capex <= 0:
        payback_status = "Sem CAPEX cadastrado"
        est_months = None
    elif recovered >= total_capex:
        payback_status = "Payback atingido"
        est_months = Decimal("0.0")
    elif net_cash_return > 0:
        payback_status = "Em recuperação (estimativa sobre caixa líquido acumulado)"
        est_months = (remaining / net_cash_return).quantize(Decimal("0.1"))
    else:
        payback_status = "Aguardando geração de caixa líquido positivo"
        est_months = None

    orders = list(db.scalars(select(Order).where(Order.status != "cancelado")).all())
    total_rev = sum((o.total_amount for o in orders), Decimal("0.00"))
    total_cogs = sum(
        (
            (it.quantity * it.unit_cost_snapshot).quantize(Decimal("0.01"))
            for o in orders
            for it in o.items
        ),
        Decimal("0.00"),
    )
    cm_ratio = (
        ((total_rev - total_cogs) / total_rev).quantize(Decimal("0.04"))
        if total_rev > 0
        else Decimal("0.0000")
    )
    break_even = (
        (fixed_costs / cm_ratio).quantize(Decimal("0.01"))
        if fixed_costs > 0 and cm_ratio > Decimal("0.01")
        else None
    )

    note = (
        "Indicadores calculados sobre movimentações financeiras efetivamente realizadas "
        "(nunca sobre faturamento bruto a prazo)."
    )
    if total_capex == 0 or fixed_costs == 0:
        note += " Cadastre o CAPEX inicial e despesas fixas para completar o ponto de equilíbrio."

    return FinancialStrategicOut(
        total_capex=total_capex,
        monthly_depreciation=monthly_dep,
        total_opex_paid=opex_paid,
        total_opex_committed=opex_committed,
        realized_inflows=inflows,
        realized_outflows=outflows,
        cumulative_net_cash_return=net_cash_return,
        remaining_to_recover=remaining,
        recovery_pct=recovery_pct,
        roi_pct=roi_pct,
        estimated_payback_months=est_months,
        payback_status=payback_status,
        fixed_costs_period=fixed_costs,
        contribution_margin_ratio_pct=(cm_ratio * Decimal("100")).quantize(Decimal("0.01")),
        break_even_revenue=break_even,
        data_quality_note=note,
    )
