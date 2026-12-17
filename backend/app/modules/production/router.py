import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.catalog.models import Product
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.inventory.service import apply_stock_movement
from app.modules.production.models import (
    Machine,
    MachineMaintenance,
    ProductionBatch,
    ProductionConsumption,
    ProductionPlan,
)
from app.modules.quality.models import Occurrence

production_router = APIRouter(prefix="/production", tags=["Produção e Máquinas"])


class MachineIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    machine_type: str = "Fabricadora de Gelo"
    manufacturer: str | None = None
    model: str | None = None
    serial_number: str | None = None
    nominal_capacity_kg_day: Decimal | None = None
    cycle_minutes: int | None = None
    power_kw: Decimal | None = None
    acquired_at: date | None = None
    investment_value: Decimal = Decimal("0.00")
    operational_status: str = "ativa"
    operating_hours_desc: str | None = None
    location: str | None = None
    notes: str | None = None


class MachineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    machine_type: str
    manufacturer: str | None = None
    model: str | None = None
    nominal_capacity_kg_day: Decimal | None = None
    cycle_minutes: int | None = None
    power_kw: Decimal | None = None
    investment_value: Decimal
    operational_status: str
    operating_hours_desc: str | None = None
    location: str | None = None


class MaintenanceIn(BaseModel):
    machine_id: uuid.UUID
    maintenance_type: str = "preventiva"
    description: str = Field(min_length=3)
    parts_used: str | None = None
    cost_amount: Decimal = Decimal("0.00")
    downtime_minutes: int = Field(default=0, ge=0)
    occurred_at: datetime | None = None
    next_due_date: date | None = None
    status: str = "concluida"
    responsible_name: str | None = None


class MaintenanceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    machine_id: uuid.UUID
    maintenance_type: str
    description: str
    cost_amount: Decimal
    downtime_minutes: int
    occurred_at: datetime
    next_due_date: date | None = None
    status: str


class ConsumptionIn(BaseModel):
    supply_product_id: uuid.UUID
    quantity: Decimal = Field(gt=0)


class BatchCreateIn(BaseModel):
    batch_code: str | None = None
    machine_id: uuid.UUID | None = None
    product_id: uuid.UUID
    started_at: datetime | None = None
    finished_at: datetime | None = None
    produced_quantity: Decimal = Field(gt=0)
    approved_quantity: Decimal = Field(ge=0)
    lost_quantity: Decimal = Field(default=Decimal("0.000"), ge=0)
    unit_estimated_cost: Decimal = Decimal("0.0000")
    responsible_employee_id: uuid.UUID | None = None
    notes: str | None = None
    consumptions: list[ConsumptionIn] = Field(default_factory=list)


class BatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    batch_code: str
    machine_id: uuid.UUID | None = None
    product_id: uuid.UUID
    started_at: datetime
    finished_at: datetime
    produced_quantity: Decimal
    approved_quantity: Decimal
    lost_quantity: Decimal
    unit_estimated_cost: Decimal
    notes: str | None = None


class PlanIn(BaseModel):
    plan_date: date
    product_id: uuid.UUID
    machine_id: uuid.UUID | None = None
    planned_quantity: Decimal = Field(gt=0)
    notes: str | None = None


class PlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    plan_date: date
    product_id: uuid.UUID
    machine_id: uuid.UUID | None = None
    planned_quantity: Decimal
    notes: str | None = None


@production_router.get(
    "/machines",
    response_model=list[MachineOut],
    dependencies=[Depends(require_permissions("machines:read"))],
)
def list_machines(db: Session = Depends(get_db)) -> list[Machine]:
    return list(db.scalars(select(Machine).order_by(Machine.name)).all())


@production_router.post("/machines", response_model=MachineOut, status_code=status.HTTP_201_CREATED)
def create_machine(
    payload: MachineIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("machines:manage")),
) -> Machine:
    if db.scalar(select(Machine).where(Machine.name == payload.name.strip())):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe uma máquina cadastrada com este nome.",
        )
    machine = Machine(**payload.model_dump(exclude={"name"}), name=payload.name.strip())
    db.add(machine)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="machine",
        entity_id=machine.id,
        action="create",
        new_values={"name": machine.name, "capacity_kg_day": str(machine.nominal_capacity_kg_day)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(machine)
    return machine


@production_router.get(
    "/maintenances",
    response_model=list[MaintenanceOut],
    dependencies=[Depends(require_permissions("machines:read"))],
)
def list_maintenances(db: Session = Depends(get_db)) -> list[MachineMaintenance]:
    return list(
        db.scalars(select(MachineMaintenance).order_by(MachineMaintenance.occurred_at.desc())).all()
    )


@production_router.post(
    "/maintenances", response_model=MaintenanceOut, status_code=status.HTTP_201_CREATED
)
def create_maintenance(
    payload: MaintenanceIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("machines:manage")),
) -> MachineMaintenance:
    maint = MachineMaintenance(
        **payload.model_dump(exclude={"occurred_at"}),
        occurred_at=payload.occurred_at or datetime.now(UTC),
    )
    db.add(maint)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="machine_maintenance",
        entity_id=maint.id,
        action="create",
        new_values={"type": maint.maintenance_type, "cost": str(maint.cost_amount)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(maint)
    return maint


@production_router.get(
    "/batches",
    response_model=list[BatchOut],
    dependencies=[Depends(require_permissions("production:read"))],
)
def list_batches(db: Session = Depends(get_db)) -> list[ProductionBatch]:
    return list(
        db.scalars(select(ProductionBatch).order_by(ProductionBatch.finished_at.desc())).all()
    )


@production_router.post("/batches", response_model=BatchOut, status_code=status.HTTP_201_CREATED)
def record_production_batch(
    payload: BatchCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("production:manage")),
) -> ProductionBatch:
    """Registra lote concluído, dá entrada como produção própria e baixa insumos consumidos."""
    product = db.scalar(select(Product).where(Product.id == payload.product_id))
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Produto não encontrado.")

    now = datetime.now(UTC)
    code = payload.batch_code or f"LOTE-{now.strftime('%Y%m%d-%H%M%S')}"
    if db.scalar(select(ProductionBatch).where(ProductionBatch.batch_code == code)):
        code = f"{code}-{uuid.uuid4().hex[:4].upper()}"

    unit_cost = (
        payload.unit_estimated_cost
        if payload.unit_estimated_cost > Decimal("0.0000")
        else product.estimated_cost
    )

    batch = ProductionBatch(
        batch_code=code,
        machine_id=payload.machine_id,
        product_id=product.id,
        started_at=payload.started_at or now,
        finished_at=payload.finished_at or now,
        produced_quantity=payload.produced_quantity,
        approved_quantity=payload.approved_quantity,
        lost_quantity=payload.lost_quantity,
        unit_estimated_cost=unit_cost,
        responsible_employee_id=payload.responsible_employee_id,
        notes=payload.notes,
    )
    db.add(batch)
    db.flush()

    if payload.approved_quantity > Decimal("0.000"):
        apply_stock_movement(
            db,
            product=product,
            origin_type="own_production",
            movement_type="production_in",
            quantity_delta=payload.approved_quantity,
            unit_cost=unit_cost,
            batch_code=batch.batch_code,
            reference_type="production_batch",
            reference_id=batch.id,
            actor=actor,
            notes=f"Produção própria {batch.batch_code}",
        )

    for cons in payload.consumptions:
        supply = db.scalar(select(Product).where(Product.id == cons.supply_product_id))
        if supply is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Insumo {cons.supply_product_id} não encontrado.",
            )
        db.add(
            ProductionConsumption(
                batch_id=batch.id,
                supply_product_id=supply.id,
                quantity=cons.quantity,
                unit_cost=supply.estimated_cost,
            )
        )
        apply_stock_movement(
            db,
            product=supply,
            origin_type="supply",
            movement_type="production_consume",
            quantity_delta=-cons.quantity,
            unit_cost=supply.estimated_cost,
            batch_code=batch.batch_code,
            reference_type="production_batch",
            reference_id=batch.id,
            actor=actor,
            notes=f"Consumo lote {batch.batch_code}",
            allow_negative_override=True,
        )

    if payload.lost_quantity > Decimal("0.000"):
        db.add(
            Occurrence(
                occurrence_type="perda_producao",
                sector="Produção",
                product_id=product.id,
                affected_quantity=payload.lost_quantity,
                estimated_cost=(payload.lost_quantity * unit_cost).quantize(Decimal("0.01")),
                description=f"Perda registrada no lote {batch.batch_code}",
                status="aberta",
                responsible_user_id=actor.id,
            )
        )

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="production_batch",
        entity_id=batch.id,
        action="create",
        new_values={
            "batch_code": batch.batch_code,
            "approved_qty": str(batch.approved_quantity),
            "lost_qty": str(batch.lost_quantity),
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(batch)
    return batch


@production_router.get(
    "/plans",
    response_model=list[PlanOut],
    dependencies=[Depends(require_permissions("production:read"))],
)
def list_plans(db: Session = Depends(get_db)) -> list[ProductionPlan]:
    return list(db.scalars(select(ProductionPlan).order_by(ProductionPlan.plan_date.desc())).all())


@production_router.post("/plans", response_model=PlanOut, status_code=status.HTTP_201_CREATED)
def create_plan(
    payload: PlanIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("production:manage")),
) -> ProductionPlan:
    plan = ProductionPlan(**payload.model_dump())
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan
