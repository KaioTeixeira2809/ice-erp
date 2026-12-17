import uuid
from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.catalog.models import Product
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.inventory.models import (
    InventoryBalance,
    InventoryCount,
    InventoryCountItem,
    InventoryMovement,
    StorageLocation,
)
from app.modules.inventory.service import apply_stock_movement, get_or_create_balance

inventory_router = APIRouter(prefix="/inventory", tags=["Estoque e Movimentações"])


class LocationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    code: str
    name: str
    location_type: str
    is_default: bool


class BalanceOut(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_sku: str
    product_name: str
    unit: str
    weight_kg: Decimal
    min_stock: Decimal
    origin_type: str
    storage_location_name: str
    quantity_on_hand: Decimal
    quantity_reserved: Decimal
    quantity_available: Decimal
    avg_unit_cost: Decimal
    below_minimum: bool


class MovementOut(BaseModel):
    id: uuid.UUID
    product_name: str
    origin_type: str
    movement_type: str
    quantity_delta: Decimal
    balance_after: Decimal
    unit_cost: Decimal
    batch_code: str | None = None
    reference_type: str
    reference_id: str
    negative_override: bool
    notes: str | None = None
    created_at: datetime


class ManualAdjustIn(BaseModel):
    product_id: uuid.UUID
    origin_type: str = "own_production"
    storage_location_id: uuid.UUID | None = None
    quantity_delta: Decimal
    movement_type: str = "adjust_in"  # adjust_in | adjust_out | loss_out
    reason: str = Field(min_length=3)
    allow_negative_override: bool = False


class PhysicalCountLineIn(BaseModel):
    product_id: uuid.UUID
    origin_type: str = "own_production"
    physical_quantity: Decimal = Field(ge=0)


class PhysicalCountIn(BaseModel):
    storage_location_id: uuid.UUID
    notes: str | None = None
    items: list[PhysicalCountLineIn] = Field(min_length=1)


@inventory_router.get(
    "/locations",
    response_model=list[LocationOut],
    dependencies=[Depends(require_permissions("inventory:read"))],
)
def list_locations(db: Session = Depends(get_db)) -> list[StorageLocation]:
    return list(db.scalars(select(StorageLocation).order_by(StorageLocation.name)).all())


@inventory_router.get(
    "/balances",
    response_model=list[BalanceOut],
    dependencies=[Depends(require_permissions("inventory:read"))],
)
def list_balances(
    origin_type: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[BalanceOut]:
    stmt = select(InventoryBalance)
    if origin_type:
        stmt = stmt.where(InventoryBalance.origin_type == origin_type)
    balances = list(db.scalars(stmt).all())
    out: list[BalanceOut] = []
    for b in balances:
        avail = b.quantity_on_hand - b.quantity_reserved
        out.append(
            BalanceOut(
                id=b.id,
                product_id=b.product_id,
                product_sku=b.product.sku,
                product_name=b.product.name,
                unit=b.product.unit,
                weight_kg=b.product.weight_kg,
                min_stock=b.product.min_stock,
                origin_type=b.origin_type,
                storage_location_name=b.location.name,
                quantity_on_hand=b.quantity_on_hand,
                quantity_reserved=b.quantity_reserved,
                quantity_available=avail,
                avg_unit_cost=b.avg_unit_cost,
                below_minimum=b.product.min_stock > 0 and b.quantity_on_hand < b.product.min_stock,
            )
        )
    return out


@inventory_router.get(
    "/movements",
    response_model=list[MovementOut],
    dependencies=[Depends(require_permissions("inventory:read"))],
)
def list_movements(
    limit: int = Query(default=80, ge=1, le=250),
    db: Session = Depends(get_db),
) -> list[MovementOut]:
    rows = list(
        db.scalars(
            select(InventoryMovement).order_by(InventoryMovement.created_at.desc()).limit(limit)
        ).all()
    )
    return [
        MovementOut(
            id=m.id,
            product_name=m.product.name,
            origin_type=m.origin_type,
            movement_type=m.movement_type,
            quantity_delta=m.quantity_delta,
            balance_after=m.balance_after,
            unit_cost=m.unit_cost,
            batch_code=m.batch_code,
            reference_type=m.reference_type,
            reference_id=m.reference_id,
            negative_override=m.negative_override,
            notes=m.notes,
            created_at=m.created_at,
        )
        for m in rows
    ]


@inventory_router.post("/adjust", status_code=status.HTTP_201_CREATED)
def manual_stock_adjustment(
    payload: ManualAdjustIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("inventory:adjust")),
) -> dict[str, str]:
    product = db.scalar(select(Product).where(Product.id == payload.product_id))
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Produto não encontrado.")

    delta = payload.quantity_delta
    if payload.movement_type in ("adjust_out", "loss_out") and delta > 0:
        delta = -delta

    movement = apply_stock_movement(
        db,
        product=product,
        origin_type=payload.origin_type,
        storage_location_id=payload.storage_location_id,
        movement_type=payload.movement_type,
        quantity_delta=delta,
        reference_type="manual_adjustment",
        reference_id=uuid.uuid4(),
        actor=actor,
        notes=payload.reason,
        allow_negative_override=payload.allow_negative_override,
    )
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="inventory_adjustment",
        entity_id=product.id,
        action=payload.movement_type,
        new_values={"delta": str(delta), "balance_after": str(movement.balance_after)},
        reason=payload.reason,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"status": "ok", "balance_after": str(movement.balance_after)}


@inventory_router.post("/physical-count", status_code=status.HTTP_201_CREATED)
def reconcile_physical_count(
    payload: PhysicalCountIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("inventory:adjust")),
) -> dict[str, str | int]:
    """Registra contagem física e gera ajustes rastreáveis para divergências."""
    count = InventoryCount(
        storage_location_id=payload.storage_location_id,
        counted_by_user_id=actor.id,
        notes=payload.notes,
    )
    db.add(count)
    db.flush()

    adjusted_items = 0
    for line in payload.items:
        product = db.scalar(select(Product).where(Product.id == line.product_id))
        if product is None:
            continue
        bal = get_or_create_balance(
            db,
            product_id=product.id,
            origin_type=line.origin_type,
            storage_location_id=payload.storage_location_id,
        )
        diff = line.physical_quantity - bal.quantity_on_hand
        db.add(
            InventoryCountItem(
                count_id=count.id,
                product_id=product.id,
                origin_type=line.origin_type,
                system_quantity=bal.quantity_on_hand,
                physical_quantity=line.physical_quantity,
                divergence=diff,
            )
        )
        if diff != Decimal("0.000"):
            adjusted_items += 1
            apply_stock_movement(
                db,
                product=product,
                origin_type=line.origin_type,
                storage_location_id=payload.storage_location_id,
                movement_type="adjust_in" if diff > 0 else "adjust_out",
                quantity_delta=diff,
                reference_type="inventory_count",
                reference_id=count.id,
                actor=actor,
                notes=f"Conciliação inventário físico ({payload.notes or 'contagem'})",
            )

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="inventory_count",
        entity_id=count.id,
        action="reconcile",
        new_values={"adjusted_items": adjusted_items},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"status": "reconciled", "adjusted_items": adjusted_items}
