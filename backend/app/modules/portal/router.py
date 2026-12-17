import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.modules.catalog.models import CustomerCustomPrice, Product
from app.modules.crm.models import Customer
from app.modules.finance.models import AccountReceivable
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.inventory.service import reserve_stock
from app.modules.logistics.models import Delivery
from app.modules.sales.models import Order, OrderItem
from app.modules.settings.models import CompanySettings

portal_router = APIRouter(prefix="/portal", tags=["Portal Externo de Pedidos (B2B/B2C)"])
_bearer = HTTPBearer(auto_error=False)


class PortalAccessEnableIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class PortalLoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class PortalCatalogItemOut(BaseModel):
    id: uuid.UUID
    sku: str
    name: str
    unit: str
    weight_kg: Decimal
    effective_price: Decimal
    price_tier_label: str


class PortalOrderItemIn(BaseModel):
    product_id: uuid.UUID
    quantity: Decimal = Field(gt=0)


class PortalOrderCreateIn(BaseModel):
    delivery_mode: str = "delivery"
    delivery_address: str | None = None
    payment_method: str = "pix"
    is_recurring: bool = False
    notes: str | None = None
    items: list[PortalOrderItemIn] = Field(min_length=1)


class PortalOrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    order_number: int
    status: str
    delivery_mode: str
    delivery_address: str | None = None
    total_amount: Decimal
    created_at: datetime


def get_portal_customer_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> tuple[User, Customer]:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Autenticação do portal necessária.",
        )
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(str(payload["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token do portal inválido ou expirado.",
        ) from exc

    if payload.get("scope") != "external_customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso restrito a contas externas de clientes.",
        )
    user = db.scalar(select(User).where(User.id == user_id))
    if user is None or not user.is_active or user.customer_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Conta do cliente inativa."
        )
    customer = db.scalar(select(Customer).where(Customer.id == user.customer_id))
    if customer is None or not customer.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Cliente inativo no cadastro."
        )
    return user, customer


@portal_router.post(
    "/admin/enable-customer/{customer_id}",
    status_code=status.HTTP_201_CREATED,
)
def enable_customer_portal_access(
    customer_id: uuid.UUID,
    payload: PortalAccessEnableIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("customers:manage")),
) -> dict[str, str]:
    """Habilita acesso exclusivo de portal B2B/B2C para um cliente existente."""
    customer = db.scalar(select(Customer).where(Customer.id == customer_id))
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cliente não encontrado.")

    email = payload.email.lower().strip()
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        if existing.scope != "external_customer" or existing.customer_id != customer.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="E-mail já utilizado por outra conta.",
            )
        existing.password_hash = hash_password(payload.password)
        existing.is_active = True
        target = existing
    else:
        target = User(
            full_name=customer.name,
            email=email,
            phone=customer.whatsapp or customer.phone,
            password_hash=hash_password(payload.password),
            scope="external_customer",
            customer_id=customer.id,
            is_active=True,
            is_superuser=False,
        )
        db.add(target)
        db.flush()

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="portal_access",
        entity_id=target.id,
        action="enable",
        new_values={"customer_id": str(customer.id), "email": email},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"status": "enabled", "email": email, "customer_name": customer.name}


@portal_router.post("/login")
def portal_login(payload: PortalLoginIn, db: Session = Depends(get_db)) -> dict:
    user = db.scalar(
        select(User).where(
            User.email == payload.email.lower().strip(),
            User.scope == "external_customer",
        )
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciais inválidas para o portal.",
        )
    if not user.is_active or user.customer_id is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Conta desativada.")

    customer = db.scalar(select(Customer).where(Customer.id == user.customer_id))
    settings = get_settings()
    token = create_access_token(
        subject=str(user.id),
        scope="external_customer",
        extra_claims={"customer_id": str(user.customer_id)},
    )
    user.last_login_at = datetime.now(UTC)
    db.commit()
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in_minutes": settings.access_token_expire_minutes,
        "customer": {
            "id": str(customer.id) if customer else None,
            "name": customer.name if customer else user.full_name,
            "customer_type": customer.customer_type if customer else "consumidor_final",
            "address": customer.address if customer else None,
        },
    }


def _resolve_portal_price(db: Session, customer: Customer, product: Product) -> tuple[Decimal, str]:
    custom = db.scalar(
        select(CustomerCustomPrice).where(
            CustomerCustomPrice.customer_id == customer.id,
            CustomerCustomPrice.product_id == product.id,
        )
    )
    if custom:
        return custom.unit_price, "Preço Negociado"
    if customer.customer_type == "distribuidor" and product.distributor_price:
        return product.distributor_price, "Tabela Distribuidor"
    if (
        customer.customer_type in ("mercado_mercearia", "bar_restaurante")
        and product.wholesale_price
    ):
        return product.wholesale_price, "Tabela Atacado"
    return product.default_price, "Tabela Padrão"


@portal_router.get("/catalog", response_model=list[PortalCatalogItemOut])
def portal_catalog(
    ctx: tuple[User, Customer] = Depends(get_portal_customer_user),
    db: Session = Depends(get_db),
) -> list[PortalCatalogItemOut]:
    _, customer = ctx
    products = list(
        db.scalars(
            select(Product).where(Product.is_active.is_(True), Product.item_type == "finished_ice")
        ).all()
    )
    out: list[PortalCatalogItemOut] = []
    for p in products:
        price, tier = _resolve_portal_price(db, customer, p)
        out.append(
            PortalCatalogItemOut(
                id=p.id,
                sku=p.sku,
                name=p.name,
                unit=p.unit,
                weight_kg=p.weight_kg,
                effective_price=price,
                price_tier_label=tier,
            )
        )
    return out


@portal_router.get("/orders", response_model=list[PortalOrderOut])
def portal_my_orders(
    ctx: tuple[User, Customer] = Depends(get_portal_customer_user),
    db: Session = Depends(get_db),
) -> list[Order]:
    _, customer = ctx
    return list(
        db.scalars(
            select(Order)
            .where(Order.customer_id == customer.id)
            .order_by(Order.order_number.desc())
        ).all()
    )


@portal_router.post("/orders", response_model=PortalOrderOut, status_code=status.HTTP_201_CREATED)
def portal_create_order(
    payload: PortalOrderCreateIn,
    request: Request,
    ctx: tuple[User, Customer] = Depends(get_portal_customer_user),
    db: Session = Depends(get_db),
) -> Order:
    user, customer = ctx
    next_num = (db.scalar(select(func.coalesce(func.max(Order.order_number), 0))) or 0) + 1
    subtotal_all = Decimal("0.00")
    item_models: list[OrderItem] = []

    for it in payload.items:
        prod = db.scalar(
            select(Product).where(Product.id == it.product_id, Product.is_active.is_(True))
        )
        if prod is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Produto indisponível."
            )
        unit_price, _ = _resolve_portal_price(db, customer, prod)
        sub = (it.quantity * unit_price).quantize(Decimal("0.01"))
        subtotal_all += sub
        item_models.append(
            OrderItem(
                product_id=prod.id,
                origin_type="own_production",
                quantity=it.quantity,
                unit_price=unit_price,
                discount_amount=Decimal("0.00"),
                subtotal=sub,
                unit_cost_snapshot=prod.estimated_cost,
                cost_confidence="estimated",
            )
        )

    sale_type = (
        "distribuicao"
        if customer.customer_type == "distribuidor"
        else "atacado"
        if customer.customer_type in ("mercado_mercearia", "bar_restaurante")
        else "varejo"
    )
    order = Order(
        order_number=next_num,
        customer_id=customer.id,
        sale_type=sale_type,
        channel="portal",
        delivery_mode=payload.delivery_mode,
        status="aguardando_confirmacao",
        payment_condition=customer.default_payment_condition,
        payment_method=payload.payment_method,
        due_date=date.today(),
        delivery_address=payload.delivery_address or customer.address,
        discount_amount=Decimal("0.00"),
        subtotal_amount=subtotal_all,
        total_amount=subtotal_all,
        stock_state="none",
        is_recurring=payload.is_recurring,
        created_by_user_id=user.id,
        notes=payload.notes,
        items=item_models,
    )
    db.add(order)
    db.flush()

    settings = db.scalar(select(CompanySettings).where(CompanySettings.singleton_key == "default"))
    if settings is None or settings.auto_reserve_on_confirmation:
        try:
            for item in order.items:
                prod = db.scalar(select(Product).where(Product.id == item.product_id))
                if prod:
                    reserve_stock(
                        db,
                        product=prod,
                        origin_type="own_production",
                        quantity=item.quantity,
                        actor=None,
                        allow_negative_override=False,
                    )
            order.stock_state = "reserved"
        except HTTPException:
            # Pedido do portal fica aguardando confirmação para programação de produção/compra
            order.stock_state = "none"

    if payload.delivery_mode == "delivery":
        db.add(
            Delivery(
                order_id=order.id,
                address=order.delivery_address,
                region=customer.neighborhood,
                status="pendente",
            )
        )

    db.add(
        AccountReceivable(
            order_id=order.id,
            customer_id=customer.id,
            installment_no=1,
            description=f"Pedido Portal #{order.order_number}",
            issue_date=date.today(),
            due_date=date.today(),
            payment_method=payload.payment_method,
            original_amount=subtotal_all,
            paid_amount=Decimal("0.00"),
            status="aberta",
        )
    )

    record_audit_log(
        db,
        actor_user_id=user.id,
        entity_type="portal_order",
        entity_id=order.id,
        action="create",
        new_values={"order_number": order.order_number, "total": str(order.total_amount)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(order)
    return order
