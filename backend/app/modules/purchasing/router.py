import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.catalog.models import Product
from app.modules.finance.models import AccountPayable, ExpenseCategory
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.inventory.service import apply_stock_movement
from app.modules.purchasing.models import Purchase, PurchaseItem, Supplier

purchasing_router = APIRouter(prefix="/purchasing", tags=["Compras e Fornecedores"])


class SupplierIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    document_number: str | None = None
    phone: str | None = None
    whatsapp: str | None = None
    email: str | None = None
    address: str | None = None
    supplied_products_desc: str | None = None
    default_payment_condition: str = "a_prazo_15d"
    lead_time_days: int = Field(default=2, ge=0)
    notes: str | None = None


class SupplierOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    document_number: str | None = None
    phone: str | None = None
    whatsapp: str | None = None
    email: str | None = None
    supplied_products_desc: str | None = None
    default_payment_condition: str
    lead_time_days: int
    is_active: bool
    notes: str | None = None


class PurchaseItemIn(BaseModel):
    product_id: uuid.UUID
    quantity: Decimal = Field(gt=0)
    unit_cost: Decimal = Field(ge=0)
    origin_type: str = "third_party"


class PurchaseCreateIn(BaseModel):
    supplier_id: uuid.UUID
    order_date: date | None = None
    expected_delivery_date: date | None = None
    freight_amount: Decimal = Decimal("0.00")
    discount_amount: Decimal = Decimal("0.00")
    payment_condition: str = "a_prazo_15d"
    due_date: date | None = None
    document_ref: str | None = None
    notes: str | None = None
    receive_immediately: bool = False
    items: list[PurchaseItemIn] = Field(min_length=1)


class PurchaseItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    product_id: uuid.UUID
    quantity: Decimal
    unit_cost: Decimal
    subtotal: Decimal
    origin_type: str


class PurchaseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    purchase_number: int
    supplier_id: uuid.UUID
    status: str
    order_date: date
    expected_delivery_date: date | None = None
    received_at: datetime | None = None
    freight_amount: Decimal
    discount_amount: Decimal
    total_amount: Decimal
    payment_condition: str
    due_date: date | None = None
    document_ref: str | None = None
    notes: str | None = None
    items: list[PurchaseItemOut] = []


@purchasing_router.get(
    "/suppliers",
    response_model=list[SupplierOut],
    dependencies=[Depends(require_permissions("suppliers:read"))],
)
def list_suppliers(db: Session = Depends(get_db)) -> list[Supplier]:
    return list(db.scalars(select(Supplier).order_by(Supplier.name)).all())


@purchasing_router.post(
    "/suppliers",
    response_model=SupplierOut,
    status_code=status.HTTP_201_CREATED,
)
def create_supplier(
    payload: SupplierIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("suppliers:manage")),
) -> Supplier:
    supplier = Supplier(**payload.model_dump())
    db.add(supplier)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="supplier",
        entity_id=supplier.id,
        action="create",
        new_values={"name": supplier.name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(supplier)
    return supplier


@purchasing_router.get(
    "/purchases",
    response_model=list[PurchaseOut],
    dependencies=[Depends(require_permissions("purchasing:read"))],
)
def list_purchases(db: Session = Depends(get_db)) -> list[Purchase]:
    return list(db.scalars(select(Purchase).order_by(Purchase.purchase_number.desc())).all())


def _post_purchase_receipt(db: Session, purchase: Purchase, actor: User) -> None:
    if purchase.status == "recebido":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Esta compra já foi recebida e lançada no estoque.",
        )

    total_qty = sum((i.quantity for i in purchase.items), Decimal("0.000"))
    freight_per_unit = (
        (purchase.freight_amount / total_qty).quantize(Decimal("0.0001"))
        if total_qty > Decimal("0.000") and purchase.freight_amount > Decimal("0.00")
        else Decimal("0.0000")
    )

    for item in purchase.items:
        product = db.scalar(select(Product).where(Product.id == item.product_id))
        if product is None:
            continue
        origin = (
            "supply"
            if product.item_type in ("packaging", "supply", "operational")
            else "third_party"
        )
        effective_cost = (item.unit_cost + freight_per_unit).quantize(Decimal("0.0001"))
        apply_stock_movement(
            db,
            product=product,
            origin_type=origin,
            movement_type="purchase_in",
            quantity_delta=item.quantity,
            unit_cost=effective_cost,
            reference_type="purchase",
            reference_id=purchase.id,
            actor=actor,
            notes=f"Compra #{purchase.purchase_number}",
        )

    purchase.status = "recebido"
    purchase.received_at = datetime.now(UTC)

    # Cria título em Contas a Pagar vinculado à compra (sem baixar caixa até pagamento efetivo)
    cat = db.scalar(
        select(ExpenseCategory).where(ExpenseCategory.name == "Compra de Mercadoria (Revenda)")
    )
    supplier = db.scalar(select(Supplier).where(Supplier.id == purchase.supplier_id))
    db.add(
        AccountPayable(
            supplier_id=purchase.supplier_id,
            purchase_id=purchase.id,
            expense_category_id=cat.id if cat else None,
            cost_center="Compras / Revenda",
            beneficiary_name=supplier.name if supplier else "Fornecedor",
            description=f"Compra #{purchase.purchase_number}",
            issue_date=purchase.order_date,
            due_date=purchase.due_date or purchase.order_date,
            original_amount=purchase.total_amount,
            paid_amount=Decimal("0.00"),
            status="aberta",
            document_ref=purchase.document_ref,
        )
    )


@purchasing_router.post(
    "/purchases",
    response_model=PurchaseOut,
    status_code=status.HTTP_201_CREATED,
)
def create_purchase(
    payload: PurchaseCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("purchasing:manage")),
) -> Purchase:
    supplier = db.scalar(select(Supplier).where(Supplier.id == payload.supplier_id))
    if supplier is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Fornecedor não encontrado."
        )

    next_num = (db.scalar(select(func.coalesce(func.max(Purchase.purchase_number), 0))) or 0) + 1
    items_subtotal = Decimal("0.00")
    item_models: list[PurchaseItem] = []

    for it in payload.items:
        prod = db.scalar(select(Product).where(Product.id == it.product_id))
        if prod is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Produto {it.product_id} não encontrado.",
            )
        sub = (it.quantity * it.unit_cost).quantize(Decimal("0.01"))
        items_subtotal += sub
        origin = (
            "supply" if prod.item_type in ("packaging", "supply", "operational") else "third_party"
        )
        item_models.append(
            PurchaseItem(
                product_id=prod.id,
                quantity=it.quantity,
                unit_cost=it.unit_cost,
                subtotal=sub,
                origin_type=origin,
            )
        )

    total = max(
        Decimal("0.00"),
        (items_subtotal + payload.freight_amount - payload.discount_amount).quantize(
            Decimal("0.01")
        ),
    )
    order_dt = payload.order_date or date.today()
    purchase = Purchase(
        purchase_number=next_num,
        supplier_id=supplier.id,
        status="pedido_realizado",
        order_date=order_dt,
        expected_delivery_date=payload.expected_delivery_date,
        freight_amount=payload.freight_amount,
        discount_amount=payload.discount_amount,
        total_amount=total,
        payment_condition=payload.payment_condition,
        due_date=payload.due_date or order_dt,
        document_ref=payload.document_ref,
        responsible_user_id=actor.id,
        notes=payload.notes,
        items=item_models,
    )
    db.add(purchase)
    db.flush()

    if payload.receive_immediately:
        _post_purchase_receipt(db, purchase, actor)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="purchase",
        entity_id=purchase.id,
        action="create",
        new_values={
            "purchase_number": purchase.purchase_number,
            "total": str(purchase.total_amount),
            "status": purchase.status,
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(purchase)
    return purchase


@purchasing_router.post("/purchases/{purchase_id}/receive", response_model=PurchaseOut)
def receive_purchase(
    purchase_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("purchasing:manage")),
) -> Purchase:
    purchase = db.scalar(select(Purchase).where(Purchase.id == purchase_id))
    if purchase is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Compra não encontrada.")

    _post_purchase_receipt(db, purchase, actor)
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="purchase",
        entity_id=purchase.id,
        action="receive",
        new_values={"status": "recebido"},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(purchase)
    return purchase
