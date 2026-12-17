import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.modules.catalog.models import Product
from app.modules.iam.models import User
from app.modules.inventory.models import (
    InventoryBalance,
    InventoryMovement,
    StorageLocation,
)
from app.modules.planning.models import Notification
from app.modules.settings.models import CompanySettings


def resolve_default_location(db: Session, origin_type: str) -> StorageLocation:
    """Seleciona o local padrão adequado conforme a origem do item."""
    preferred_code = {
        "own_production": "CAMARA_PROPRIA",
        "third_party": "FREEZER_REVENDA",
        "supply": "DEPOSITO_INSUMOS",
    }.get(origin_type, "CAMARA_PROPRIA")

    loc = db.scalar(select(StorageLocation).where(StorageLocation.code == preferred_code))
    if loc is None:
        loc = db.scalar(select(StorageLocation).where(StorageLocation.is_default.is_(True)))
    if loc is None:
        loc = StorageLocation(
            code="CAMARA_PROPRIA",
            name="Câmara Fria Própria",
            location_type="cold_room",
            is_default=True,
        )
        db.add(loc)
        db.flush()
    return loc


def get_or_create_balance(
    db: Session,
    *,
    product_id: uuid.UUID,
    origin_type: str,
    storage_location_id: uuid.UUID | None = None,
) -> InventoryBalance:
    if storage_location_id is None:
        storage_location_id = resolve_default_location(db, origin_type).id

    stmt = (
        select(InventoryBalance)
        .where(
            InventoryBalance.product_id == product_id,
            InventoryBalance.origin_type == origin_type,
            InventoryBalance.storage_location_id == storage_location_id,
        )
        .with_for_update()
    )
    balance = db.scalar(stmt)
    if balance is None:
        balance = InventoryBalance(
            product_id=product_id,
            origin_type=origin_type,
            storage_location_id=storage_location_id,
            quantity_on_hand=Decimal("0.000"),
            quantity_reserved=Decimal("0.000"),
            avg_unit_cost=Decimal("0.0000"),
        )
        db.add(balance)
        db.flush()
    return balance


def _check_min_stock_alert(db: Session, product: Product) -> None:
    if product.min_stock <= Decimal("0.000"):
        return
    total = db.scalar(
        select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0)).where(
            InventoryBalance.product_id == product.id
        )
    ) or Decimal("0.000")

    if Decimal(total) < product.min_stock:
        existing = db.scalar(
            select(Notification).where(
                Notification.category == "estoque_minimo",
                Notification.reference_id == str(product.id),
                Notification.is_resolved.is_(False),
            )
        )
        if existing is None:
            db.add(
                Notification(
                    title=f"Estoque abaixo do mínimo: {product.name}",
                    message=(
                        f"Saldo atual ({total} {product.unit}) está abaixo do mínimo "
                        f"configurado ({product.min_stock} {product.unit})."
                    ),
                    category="estoque_minimo",
                    priority="alta",
                    target_permission="inventory:read",
                    reference_type="product",
                    reference_id=str(product.id),
                )
            )


def apply_stock_movement(
    db: Session,
    *,
    product: Product,
    origin_type: str,
    movement_type: str,
    quantity_delta: Decimal,
    unit_cost: Decimal | None = None,
    reference_type: str,
    reference_id: str | uuid.UUID,
    actor: User | None,
    storage_location_id: uuid.UUID | None = None,
    batch_code: str | None = None,
    notes: str | None = None,
    allow_negative_override: bool = False,
) -> InventoryMovement:
    """Aplica entrada ou saída física imutável preservando origem e custo médio."""
    balance = get_or_create_balance(
        db,
        product_id=product.id,
        origin_type=origin_type,
        storage_location_id=storage_location_id,
    )

    new_qty = balance.quantity_on_hand + quantity_delta
    used_override = False

    if new_qty < Decimal("0.000"):
        settings = db.scalar(
            select(CompanySettings).where(CompanySettings.singleton_key == "default")
        )
        can_override = bool(
            settings
            and settings.allow_negative_stock_with_override
            and allow_negative_override
            and actor is not None
            and actor.has_permission("inventory:allow_negative_override")
        )
        if not can_override:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Saldo insuficiente para '{product.name}' ({origin_type}). "
                    f"Disponível: {balance.quantity_on_hand}, solicitado: {abs(quantity_delta)}."
                ),
            )
        used_override = True

    effective_cost = unit_cost if unit_cost is not None else balance.avg_unit_cost
    if effective_cost <= Decimal("0.0000") and product.estimated_cost > Decimal("0.0000"):
        effective_cost = product.estimated_cost

    if quantity_delta > Decimal("0.000") and movement_type in ("production_in", "purchase_in"):
        prev_qty = max(balance.quantity_on_hand, Decimal("0.000"))
        total_qty = prev_qty + quantity_delta
        if total_qty > Decimal("0.000"):
            total_val = (prev_qty * balance.avg_unit_cost) + (quantity_delta * effective_cost)
            balance.avg_unit_cost = (total_val / total_qty).quantize(Decimal("0.0001"))
        if product.estimated_cost <= Decimal("0.0000") and effective_cost > Decimal("0.0000"):
            product.estimated_cost = effective_cost

    balance.quantity_on_hand = new_qty

    movement = InventoryMovement(
        product_id=product.id,
        storage_location_id=balance.storage_location_id,
        origin_type=origin_type,
        movement_type=movement_type,
        quantity_delta=quantity_delta,
        balance_after=new_qty,
        unit_cost=effective_cost,
        batch_code=batch_code,
        reference_type=reference_type,
        reference_id=str(reference_id),
        negative_override=used_override,
        notes=notes,
        created_by_user_id=actor.id if actor else None,
    )
    db.add(movement)

    if used_override:
        record_audit_log(
            db,
            actor_user_id=actor.id if actor else None,
            entity_type="inventory_balance",
            entity_id=balance.id,
            action="negative_stock_override",
            new_values={
                "product": product.name,
                "origin_type": origin_type,
                "balance_after": str(new_qty),
            },
            reason=notes or "Exceção autorizada para saldo negativo",
        )
        db.add(
            Notification(
                title=f"Saldo negativo autorizado: {product.name}",
                message=(
                    f"Operação gerou saldo {new_qty} {product.unit} ({origin_type}) "
                    "mediante exceção autorizada. Necessário conciliar."
                ),
                category="saldo_negativo",
                priority="alta",
                target_permission="inventory:adjust",
                reference_type="product",
                reference_id=str(product.id),
            )
        )

    _check_min_stock_alert(db, product)
    return movement


def reserve_stock(
    db: Session,
    *,
    product: Product,
    origin_type: str,
    quantity: Decimal,
    actor: User | None,
    allow_negative_override: bool = False,
) -> InventoryBalance:
    balance = get_or_create_balance(db, product_id=product.id, origin_type=origin_type)
    available = balance.quantity_on_hand - balance.quantity_reserved
    if available < quantity:
        settings = db.scalar(
            select(CompanySettings).where(CompanySettings.singleton_key == "default")
        )
        can_override = bool(
            settings
            and settings.allow_negative_stock_with_override
            and allow_negative_override
            and actor is not None
            and actor.has_permission("inventory:allow_negative_override")
        )
        if not can_override:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Saldo livre insuficiente para reserva de '{product.name}' ({origin_type}). "
                    f"Livre: {available}, solicitado: {quantity}."
                ),
            )
    balance.quantity_reserved = balance.quantity_reserved + quantity
    return balance


def release_reservation(
    db: Session,
    *,
    product_id: uuid.UUID,
    origin_type: str,
    quantity: Decimal,
) -> None:
    balance = get_or_create_balance(db, product_id=product_id, origin_type=origin_type)
    balance.quantity_reserved = max(Decimal("0.000"), balance.quantity_reserved - quantity)
