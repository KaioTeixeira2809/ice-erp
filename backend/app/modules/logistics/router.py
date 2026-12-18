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
from app.modules.inventory.service import apply_stock_movement, release_reservation
from app.modules.logistics.models import Delivery, Vehicle, VehicleExpenseLog
from app.modules.sales.models import Order

logistics_router = APIRouter(prefix="/logistics", tags=["Logística, Entregas e Frota"])


class VehicleIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    model: str = Field(min_length=2, max_length=100)
    plate: str = Field(min_length=4, max_length=20)
    year: int | None = None
    capacity_kg: Decimal = Decimal("500.00")
    avg_km_per_liter: Decimal | None = None
    current_km: int = Field(default=0, ge=0)
    notes: str | None = None


class VehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    model: str
    plate: str
    year: int | None = None
    capacity_kg: Decimal
    avg_km_per_liter: Decimal | None = None
    current_km: int
    status: str


class VehicleExpenseIn(BaseModel):
    vehicle_id: uuid.UUID
    log_type: str = "abastecimento"
    log_date: date | None = None
    odometer_km: int = Field(ge=0)
    liters: Decimal | None = None
    cost_amount: Decimal = Field(gt=0)
    description: str | None = None


class VehicleExpenseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    vehicle_id: uuid.UUID
    log_type: str
    log_date: date
    odometer_km: int
    liters: Decimal | None = None
    cost_amount: Decimal
    description: str | None = None


class DeliveryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    order_id: uuid.UUID
    order_number: int | None = None
    customer_name: str | None = None
    vehicle_id: uuid.UUID | None = None
    driver_employee_id: uuid.UUID | None = None
    address: str | None = None
    region: str | None = None
    scheduled_at: datetime | None = None
    prep_started_at: datetime | None = None
    dispatched_at: datetime | None = None
    delivered_at: datetime | None = None
    status: str
    is_on_time: bool | None = None
    estimated_cost: Decimal
    prep_minutes: int | None = None
    transit_minutes: int | None = None
    total_minutes: int | None = None
    proof_note: str | None = None


class DeliveryUpdateIn(BaseModel):
    status: str | None = None
    vehicle_id: uuid.UUID | None = None
    driver_employee_id: uuid.UUID | None = None
    estimated_cost: Decimal | None = None
    proof_note: str | None = None


def _minutes_between(start: datetime | None, end: datetime | None) -> int | None:
    if not start or not end:
        return None
    s = start if start.tzinfo else start.replace(tzinfo=UTC)
    e = end if end.tzinfo else end.replace(tzinfo=UTC)
    return max(0, int((e - s).total_seconds() // 60))


def _serialize_delivery(d: Delivery) -> DeliveryOut:
    prep = _minutes_between(d.prep_started_at or d.created_at, d.dispatched_at)
    transit = _minutes_between(d.dispatched_at, d.delivered_at)
    total = _minutes_between(d.prep_started_at or d.created_at, d.delivered_at)
    return DeliveryOut(
        id=d.id,
        order_id=d.order_id,
        order_number=d.order.order_number if d.order else None,
        customer_name=d.order.customer.name if d.order and d.order.customer else None,
        vehicle_id=d.vehicle_id,
        driver_employee_id=d.driver_employee_id,
        address=d.address,
        region=d.region,
        scheduled_at=d.scheduled_at,
        prep_started_at=d.prep_started_at,
        dispatched_at=d.dispatched_at,
        delivered_at=d.delivered_at,
        status=d.status,
        is_on_time=d.is_on_time,
        estimated_cost=d.estimated_cost,
        prep_minutes=prep,
        transit_minutes=transit,
        total_minutes=total,
        proof_note=d.proof_note,
    )


@logistics_router.get(
    "/vehicles",
    response_model=list[VehicleOut],
    dependencies=[Depends(require_permissions("vehicles:read"))],
)
def list_vehicles(db: Session = Depends(get_db)) -> list[Vehicle]:
    return list(db.scalars(select(Vehicle).order_by(Vehicle.name)).all())


@logistics_router.post("/vehicles", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def create_vehicle(
    payload: VehicleIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("vehicles:manage")),
) -> Vehicle:
    plate = payload.plate.strip().upper()
    if db.scalar(select(Vehicle).where(Vehicle.plate == plate)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Já existe veículo com esta placa."
        )
    vehicle = Vehicle(**payload.model_dump(exclude={"plate"}), plate=plate)
    db.add(vehicle)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="vehicle",
        entity_id=vehicle.id,
        action="create",
        new_values={"name": vehicle.name, "plate": vehicle.plate},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(vehicle)
    return vehicle


@logistics_router.get(
    "/vehicle-expenses",
    response_model=list[VehicleExpenseOut],
    dependencies=[Depends(require_permissions("vehicles:read"))],
)
def list_vehicle_expenses(db: Session = Depends(get_db)) -> list[VehicleExpenseLog]:
    return list(
        db.scalars(select(VehicleExpenseLog).order_by(VehicleExpenseLog.log_date.desc())).all()
    )


@logistics_router.post(
    "/vehicle-expenses",
    response_model=VehicleExpenseOut,
    status_code=status.HTTP_201_CREATED,
)
def create_vehicle_expense(
    payload: VehicleExpenseIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("vehicles:manage")),
) -> VehicleExpenseLog:
    vehicle = db.scalar(select(Vehicle).where(Vehicle.id == payload.vehicle_id))
    if vehicle is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Veículo não encontrado.")
    if payload.odometer_km > vehicle.current_km:
        vehicle.current_km = payload.odometer_km

    log = VehicleExpenseLog(
        **payload.model_dump(exclude={"log_date"}),
        log_date=payload.log_date or date.today(),
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


@logistics_router.get(
    "/deliveries",
    response_model=list[DeliveryOut],
    dependencies=[Depends(require_permissions("deliveries:read"))],
)
def list_deliveries(db: Session = Depends(get_db)) -> list[DeliveryOut]:
    rows = list(db.scalars(select(Delivery).order_by(Delivery.created_at.desc())).all())
    return [_serialize_delivery(d) for d in rows]


@logistics_router.get(
    "/routes-grouped",
    dependencies=[Depends(require_permissions("deliveries:read"))],
)
def list_grouped_routes(db: Session = Depends(get_db)) -> list[dict]:
    """Agrupa entregas ativas por região/bairro para roteirização sequencial."""
    rows = list(
        db.scalars(
            select(Delivery)
            .where(Delivery.status.in_(["pendente", "em_preparacao", "pronto", "saiu_entrega"]))
            .order_by(Delivery.scheduled_at.asc(), Delivery.created_at.asc())
        ).all()
    )
    groups: dict[str, list[DeliveryOut]] = {}
    for d in rows:
        reg = (d.region or "Sem região definida").strip()
        groups.setdefault(reg, []).append(_serialize_delivery(d))
    return [
        {
            "region": reg,
            "count": len(items),
            "deliveries": [i.model_dump(mode="json") for i in items],
        }
        for reg, items in sorted(groups.items(), key=lambda kv: -len(kv[1]))
    ]


@logistics_router.patch("/deliveries/{delivery_id}", response_model=DeliveryOut)
def update_delivery(
    delivery_id: uuid.UUID,
    payload: DeliveryUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("deliveries:manage")),
) -> DeliveryOut:
    """Atualiza entrega em 1 toque, mede tempos de preparação/deslocamento e baixa estoque."""
    delivery = db.scalar(select(Delivery).where(Delivery.id == delivery_id))
    if delivery is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entrega não encontrada.")

    now = datetime.now(UTC)
    if payload.vehicle_id is not None:
        delivery.vehicle_id = payload.vehicle_id
    if payload.driver_employee_id is not None:
        delivery.driver_employee_id = payload.driver_employee_id
    if payload.estimated_cost is not None:
        delivery.estimated_cost = payload.estimated_cost
    if payload.proof_note is not None:
        delivery.proof_note = payload.proof_note

    if payload.status is not None:
        delivery.status = payload.status
        order: Order | None = delivery.order
        old_order_status = order.status if order else None
        if payload.status == "em_preparacao":
            delivery.prep_started_at = delivery.prep_started_at or now
            if order and order.status != "cancelado":
                order.status = "em_preparacao"
        elif payload.status == "pronto":
            delivery.prep_started_at = delivery.prep_started_at or now
            if order and order.status != "cancelado":
                order.status = "pronto"
        elif payload.status == "saiu_entrega":
            delivery.prep_started_at = delivery.prep_started_at or delivery.created_at
            delivery.dispatched_at = delivery.dispatched_at or now
            if order and order.status != "cancelado":
                order.status = "saiu_entrega"
                if order.stock_state != "deducted":
                    for item in order.items:
                        prod = db.scalar(select(Product).where(Product.id == item.product_id))
                        if prod:
                            if order.stock_state == "reserved":
                                release_reservation(
                                    db,
                                    product_id=item.product_id,
                                    origin_type=item.origin_type,
                                    quantity=item.quantity,
                                )
                            apply_stock_movement(
                                db,
                                product=prod,
                                origin_type=item.origin_type,
                                movement_type="sale_out",
                                quantity_delta=-item.quantity,
                                unit_cost=item.unit_cost_snapshot,
                                reference_type="order",
                                reference_id=order.id,
                                actor=actor,
                                notes=f"Expedição Entrega Pedido #{order.order_number}",
                                allow_negative_override=True,
                            )
                    order.stock_state = "deducted"
        elif payload.status == "entregue":
            delivery.dispatched_at = delivery.dispatched_at or now
            delivery.delivered_at = now
            if delivery.scheduled_at:
                sched = (
                    delivery.scheduled_at
                    if delivery.scheduled_at.tzinfo
                    else delivery.scheduled_at.replace(tzinfo=UTC)
                )
                delivery.is_on_time = now <= sched
            else:
                delivery.is_on_time = True
            if order and order.status != "cancelado":
                order.status = "entregue"

        if order and old_order_status != order.status:
            record_audit_log(
                db,
                actor_user_id=actor.id,
                entity_type="order",
                entity_id=order.id,
                action="logistics_sync",
                old_values={"status": old_order_status},
                new_values={"status": order.status},
                ip_address=get_client_ip(request),
            )

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="delivery",
        entity_id=delivery.id,
        action="update",
        new_values={"status": delivery.status},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(delivery)
    return _serialize_delivery(delivery)
