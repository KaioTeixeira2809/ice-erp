import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.catalog.models import CustomerCustomPrice, Product, ProductCategory
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User

catalog_router = APIRouter(prefix="/catalog", tags=["Produtos e Formação de Preços"])


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    description: str | None = None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    category_id: uuid.UUID | None = None
    sku: str
    name: str
    item_type: str
    unit: str
    weight_kg: Decimal
    packaging_desc: str | None = None
    estimated_cost: Decimal
    default_price: Decimal
    wholesale_price: Decimal | None = None
    distributor_price: Decimal | None = None
    min_suggested_price: Decimal | None = None
    min_stock: Decimal
    available_origins: str
    is_active: bool
    notes: str | None = None


class ProductCreateIn(BaseModel):
    sku: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=140)
    category_id: uuid.UUID | None = None
    item_type: str = "finished_ice"
    unit: str = "saco"
    weight_kg: Decimal = Decimal("0.000")
    packaging_desc: str | None = None
    estimated_cost: Decimal = Decimal("0.0000")
    default_price: Decimal = Decimal("0.00")
    wholesale_price: Decimal | None = None
    distributor_price: Decimal | None = None
    min_suggested_price: Decimal | None = None
    min_stock: Decimal = Decimal("0.000")
    available_origins: str = "both"
    notes: str | None = None


class ProductUpdateIn(BaseModel):
    name: str | None = None
    estimated_cost: Decimal | None = None
    default_price: Decimal | None = None
    wholesale_price: Decimal | None = None
    distributor_price: Decimal | None = None
    min_suggested_price: Decimal | None = None
    min_stock: Decimal | None = None
    is_active: bool | None = None
    notes: str | None = None


class CustomPriceIn(BaseModel):
    customer_id: uuid.UUID
    product_id: uuid.UUID
    sale_type: str = "all"
    unit_price: Decimal = Field(gt=0)
    min_quantity: Decimal = Decimal("1.000")
    notes: str | None = None


class CustomPriceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    customer_id: uuid.UUID
    product_id: uuid.UUID
    sale_type: str
    unit_price: Decimal
    min_quantity: Decimal
    notes: str | None = None


class PriceSimulationIn(BaseModel):
    product_id: uuid.UUID | None = None
    current_price: Decimal = Decimal("0.00")
    production_or_purchase_cost: Decimal = Decimal("0.00")
    packaging_cost: Decimal = Decimal("0.00")
    energy_cost: Decimal = Decimal("0.00")
    water_cost: Decimal = Decimal("0.00")
    labor_cost: Decimal = Decimal("0.00")
    fuel_cost: Decimal = Decimal("0.00")
    indirect_allocated_cost: Decimal = Decimal("0.00")
    payment_fee_pct: Decimal = Decimal("0.00")
    tax_pct: Decimal = Decimal("0.00")
    desired_margin_pct: Decimal = Field(default=Decimal("35.00"), ge=0, lt=95)


class PriceSimulationOut(BaseModel):
    total_estimated_cost: Decimal
    recommended_price: Decimal
    current_price: Decimal
    price_difference: Decimal
    unit_contribution_margin: Decimal
    effective_margin_pct: Decimal
    recommendation_note: str


@catalog_router.get(
    "/categories",
    response_model=list[CategoryOut],
    dependencies=[Depends(require_permissions("products:read"))],
)
def list_categories(db: Session = Depends(get_db)) -> list[ProductCategory]:
    return list(db.scalars(select(ProductCategory).order_by(ProductCategory.name)).all())


@catalog_router.get(
    "/products",
    response_model=list[ProductOut],
    dependencies=[Depends(require_permissions("products:read"))],
)
def list_products(
    item_type: str | None = Query(default=None),
    active_only: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[Product]:
    stmt = select(Product)
    if item_type:
        stmt = stmt.where(Product.item_type == item_type)
    if active_only:
        stmt = stmt.where(Product.is_active.is_(True))
    return list(db.scalars(stmt.order_by(Product.name)).all())


@catalog_router.post("/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("products:manage")),
) -> Product:
    sku = payload.sku.strip().upper()
    if db.scalar(select(Product).where(Product.sku == sku)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um produto cadastrado com este código SKU.",
        )
    product = Product(**payload.model_dump(exclude={"sku"}), sku=sku)
    db.add(product)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="product",
        entity_id=product.id,
        action="create",
        new_values={"sku": product.sku, "name": product.name, "price": str(product.default_price)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(product)
    return product


@catalog_router.patch("/products/{product_id}", response_model=ProductOut)
def update_product(
    product_id: uuid.UUID,
    payload: ProductUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("products:manage")),
) -> Product:
    product = db.scalar(select(Product).where(Product.id == product_id))
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Produto não encontrado.")

    old_vals = {
        "default_price": str(product.default_price),
        "estimated_cost": str(product.estimated_cost),
        "min_stock": str(product.min_stock),
    }
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(product, field, val)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="product",
        entity_id=product.id,
        action="update",
        old_values=old_vals,
        new_values={
            "default_price": str(product.default_price),
            "estimated_cost": str(product.estimated_cost),
            "min_stock": str(product.min_stock),
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(product)
    return product


@catalog_router.get(
    "/custom-prices",
    response_model=list[CustomPriceOut],
    dependencies=[Depends(require_permissions("products:read"))],
)
def list_custom_prices(
    customer_id: uuid.UUID | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[CustomerCustomPrice]:
    stmt = select(CustomerCustomPrice)
    if customer_id:
        stmt = stmt.where(CustomerCustomPrice.customer_id == customer_id)
    return list(db.scalars(stmt).all())


@catalog_router.post(
    "/custom-prices",
    response_model=CustomPriceOut,
    status_code=status.HTTP_201_CREATED,
)
def upsert_custom_price(
    payload: CustomPriceIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("products:manage")),
) -> CustomerCustomPrice:
    existing = db.scalar(
        select(CustomerCustomPrice).where(
            CustomerCustomPrice.customer_id == payload.customer_id,
            CustomerCustomPrice.product_id == payload.product_id,
            CustomerCustomPrice.sale_type == payload.sale_type,
        )
    )
    if existing:
        existing.unit_price = payload.unit_price
        existing.min_quantity = payload.min_quantity
        existing.notes = payload.notes
        target = existing
    else:
        target = CustomerCustomPrice(**payload.model_dump())
        db.add(target)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="customer_custom_price",
        entity_id=target.id,
        action="upsert",
        new_values={
            "customer_id": str(payload.customer_id),
            "product_id": str(payload.product_id),
            "unit_price": str(payload.unit_price),
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(target)
    return target


@catalog_router.post(
    "/simulate-price",
    response_model=PriceSimulationOut,
    dependencies=[Depends(require_permissions("products:read"))],
)
def simulate_price(payload: PriceSimulationIn, db: Session = Depends(get_db)) -> PriceSimulationOut:
    """Simula formação de preço com todos os custos sem alterar o preço vigente."""
    current = payload.current_price
    if payload.product_id and current <= Decimal("0.00"):
        product = db.scalar(select(Product).where(Product.id == payload.product_id))
        if product:
            current = product.default_price

    base_cost = (
        payload.production_or_purchase_cost
        + payload.packaging_cost
        + payload.energy_cost
        + payload.water_cost
        + payload.labor_cost
        + payload.fuel_cost
        + payload.indirect_allocated_cost
    ).quantize(Decimal("0.01"))

    deduction_ratio = (payload.payment_fee_pct + payload.tax_pct) / Decimal("100")
    margin_ratio = payload.desired_margin_pct / Decimal("100")
    divisor = Decimal("1.00") - deduction_ratio - margin_ratio
    if divisor <= Decimal("0.02"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Soma de margem desejada, taxas e impostos deve ser menor que 98%.",
        )

    recommended = (base_cost / divisor).quantize(Decimal("0.01"))
    variable_deductions_on_current = (current * deduction_ratio).quantize(Decimal("0.01"))
    unit_margin = (current - base_cost - variable_deductions_on_current).quantize(Decimal("0.01"))
    effective_pct = (
        ((unit_margin / current) * Decimal("100")).quantize(Decimal("0.01"))
        if current > Decimal("0.00")
        else Decimal("0.00")
    )

    diff = (recommended - current).quantize(Decimal("0.01"))
    if diff > Decimal("0.20"):
        note = (
            f"Preço atual está R$ {diff} abaixo do recomendado para atingir "
            f"{payload.desired_margin_pct}% de margem. Avaliação do gestor recomendada."
        )
    elif diff < Decimal("-0.20"):
        note = (
            f"Preço atual entrega margem superior à meta ({effective_pct}%). "
            "Há folga para negociação em atacado/recorrência."
        )
    else:
        note = "Preço atual alinhado à margem desejada."

    return PriceSimulationOut(
        total_estimated_cost=base_cost,
        recommended_price=recommended,
        current_price=current,
        price_difference=diff,
        unit_contribution_margin=unit_margin,
        effective_margin_pct=effective_pct,
        recommendation_note=note,
    )
