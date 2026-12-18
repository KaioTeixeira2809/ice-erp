import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import AuditLog, record_audit_log
from app.core.database import get_db
from app.core.idempotency import (
    compute_request_hash,
    get_idempotent_response,
    save_idempotent_response,
)
from app.modules.catalog.models import CustomerCustomPrice, Product
from app.modules.crm.models import Customer
from app.modules.finance.models import AccountReceivable, FinancialAccount, FinancialTransaction
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.inventory.models import InventoryBalance
from app.modules.inventory.service import (
    apply_stock_movement,
    release_reservation,
    reserve_stock,
)
from app.modules.logistics.models import Delivery
from app.modules.sales.models import Order, OrderItem
from app.modules.settings.models import CompanySettings

sales_router = APIRouter(prefix="/sales", tags=["Comercial, Vendas e Pedidos"])


class OrderItemIn(BaseModel):
    product_id: uuid.UUID
    origin_type: str = "own_production"  # own_production | third_party
    quantity: Decimal = Field(gt=0)
    unit_price: Decimal | None = None
    discount_amount: Decimal = Decimal("0.00")


class OrderCreateIn(BaseModel):
    customer_id: uuid.UUID
    sale_type: str = "varejo"
    channel: str = "balcao"
    delivery_mode: str = "delivery"  # pickup | delivery
    payment_condition: str = "a_vista"  # a_vista | a_prazo | parcelado
    payment_method: str = "pix"
    installments: int = Field(default=1, ge=1, le=12)
    paid_now: bool = False
    financial_account_id: uuid.UUID | None = None
    due_date: date | None = None
    expected_delivery_at: datetime | None = None
    delivery_address: str | None = None
    discount_amount: Decimal = Decimal("0.00")
    is_recurring: bool = False
    allow_negative_override: bool = False
    notes: str | None = None
    items: list[OrderItemIn] = Field(min_length=1)


class OrderStatusIn(BaseModel):
    status: str


class OrderCancelIn(BaseModel):
    reason: str = Field(min_length=3)


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    product_id: uuid.UUID
    product_name: str | None = None
    origin_type: str
    quantity: Decimal
    unit_price: Decimal
    discount_amount: Decimal
    subtotal: Decimal
    unit_cost_snapshot: Decimal
    cost_confidence: str


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    order_number: int
    customer_id: uuid.UUID
    customer_name: str | None = None
    created_by_user_id: uuid.UUID | None = None
    created_by_name: str | None = None
    sale_type: str
    channel: str
    delivery_mode: str
    status: str
    payment_condition: str
    payment_method: str
    payment_status: str = "pendente"  # pago | atrasado | pendente | parcial | cancelado
    paid_amount: Decimal = Decimal("0.00")
    remaining_amount: Decimal = Decimal("0.00")
    delivery_status: str | None = None
    due_date: date | None = None
    delivery_address: str | None = None
    discount_amount: Decimal
    subtotal_amount: Decimal
    total_amount: Decimal
    stock_state: str
    is_recurring: bool
    cancel_reason: str | None = None
    notes: str | None = None
    created_at: datetime
    items: list[OrderItemOut] = []


def _compute_payment_status(
    order: Order,
    recs: list[AccountReceivable],
    today: date,
) -> tuple[str, Decimal, Decimal]:
    if order.status == "cancelado":
        return "cancelado", Decimal("0.00"), Decimal("0.00")
    if not recs:
        if order.total_amount <= Decimal("0.00"):
            return "cancelado", Decimal("0.00"), Decimal("0.00")
        return "pendente", Decimal("0.00"), order.total_amount

    active = [r for r in recs if r.status != "cancelada"]
    if not active:
        return "cancelado", Decimal("0.00"), Decimal("0.00")

    orig = sum((r.original_amount for r in active), Decimal("0.00"))
    paid = sum((r.paid_amount for r in active), Decimal("0.00"))
    rem = max(Decimal("0.00"), orig - paid)
    if rem == Decimal("0.00"):
        return "pago", paid, rem
    if any(
        r.due_date < today and (r.original_amount - r.paid_amount) > Decimal("0.00") for r in active
    ):
        return "atrasado", paid, rem
    if paid > Decimal("0.00"):
        return "parcial", paid, rem
    return "pendente", paid, rem


def _serialize_order(
    order: Order,
    *,
    recs: list[AccountReceivable] | None = None,
    delivery: Delivery | None = None,
    user_name: str | None = None,
    db: Session | None = None,
) -> OrderOut:
    today = date.today()
    if recs is None and db is not None:
        recs = list(
            db.scalars(
                select(AccountReceivable).where(AccountReceivable.order_id == order.id)
            ).all()
        )
    if delivery is None and db is not None and order.delivery_mode == "delivery":
        delivery = db.scalar(select(Delivery).where(Delivery.order_id == order.id))
    if user_name is None and db is not None and order.created_by_user_id is not None:
        u = db.scalar(select(User).where(User.id == order.created_by_user_id))
        user_name = u.full_name if u else None

    pay_status, paid_amt, rem_amt = _compute_payment_status(order, recs or [], today)
    items_out = [
        OrderItemOut(
            id=it.id,
            product_id=it.product_id,
            product_name=it.product.name if it.product else None,
            origin_type=it.origin_type,
            quantity=it.quantity,
            unit_price=it.unit_price,
            discount_amount=it.discount_amount,
            subtotal=it.subtotal,
            unit_cost_snapshot=it.unit_cost_snapshot,
            cost_confidence=it.cost_confidence,
        )
        for it in order.items
    ]
    return OrderOut(
        id=order.id,
        order_number=order.order_number,
        customer_id=order.customer_id,
        customer_name=order.customer.name if order.customer else None,
        created_by_user_id=order.created_by_user_id,
        created_by_name=user_name,
        sale_type=order.sale_type,
        channel=order.channel,
        delivery_mode=order.delivery_mode,
        status=order.status,
        payment_condition=order.payment_condition,
        payment_method=order.payment_method,
        payment_status=pay_status,
        paid_amount=paid_amt,
        remaining_amount=rem_amt,
        delivery_status=delivery.status if delivery else None,
        due_date=order.due_date,
        delivery_address=order.delivery_address,
        discount_amount=order.discount_amount,
        subtotal_amount=order.subtotal_amount,
        total_amount=order.total_amount,
        stock_state=order.stock_state,
        is_recurring=order.is_recurring,
        cancel_reason=order.cancel_reason,
        notes=order.notes,
        created_at=order.created_at,
        items=items_out,
    )


def _resolve_unit_price(
    db: Session, *, customer_id: uuid.UUID, product: Product, sale_type: str, quantity: Decimal
) -> Decimal:
    custom = db.scalar(
        select(CustomerCustomPrice).where(
            CustomerCustomPrice.customer_id == customer_id,
            CustomerCustomPrice.product_id == product.id,
            CustomerCustomPrice.sale_type.in_([sale_type, "all"]),
            CustomerCustomPrice.min_quantity <= quantity,
        )
    )
    if custom:
        return custom.unit_price
    if sale_type == "distribuicao" and product.distributor_price:
        return product.distributor_price
    if sale_type == "atacado" and product.wholesale_price:
        return product.wholesale_price
    return product.default_price


def _resolve_cost_snapshot(
    db: Session, *, product: Product, origin_type: str
) -> tuple[Decimal, str]:
    bal = db.scalar(
        select(InventoryBalance).where(
            InventoryBalance.product_id == product.id,
            InventoryBalance.origin_type == origin_type,
        )
    )
    if bal and bal.avg_unit_cost > Decimal("0.0000"):
        return bal.avg_unit_cost, "measured"
    if product.estimated_cost > Decimal("0.0000"):
        return product.estimated_cost, "estimated"
    return Decimal("0.0000"), "estimated"


def _deduct_order_stock(
    db: Session, *, order: Order, actor: User, allow_negative_override: bool
) -> None:
    if order.stock_state == "deducted":
        return
    for item in order.items:
        product = db.scalar(select(Product).where(Product.id == item.product_id))
        if product is None:
            continue
        if order.stock_state == "reserved":
            release_reservation(
                db,
                product_id=item.product_id,
                origin_type=item.origin_type,
                quantity=item.quantity,
            )
        apply_stock_movement(
            db,
            product=product,
            origin_type=item.origin_type,
            movement_type="sale_out",
            quantity_delta=-item.quantity,
            unit_cost=item.unit_cost_snapshot,
            reference_type="order",
            reference_id=order.id,
            actor=actor,
            notes=f"Venda #{order.order_number}",
            allow_negative_override=allow_negative_override,
        )
    order.stock_state = "deducted"


@sales_router.get(
    "/orders",
    response_model=list[OrderOut],
    dependencies=[Depends(require_permissions("orders:read"))],
)
def list_orders(
    status_filter: str | None = Query(default=None, alias="status"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    order_number: int | None = Query(default=None),
    customer_id: uuid.UUID | None = Query(default=None),
    product_id: uuid.UUID | None = Query(default=None),
    min_qty: Decimal | None = Query(default=None),
    payment_status: str | None = Query(default=None),
    payment_method: str | None = Query(default=None),
    payment_condition: str | None = Query(default=None),
    created_by_user_id: uuid.UUID | None = Query(default=None),
    sale_type: str | None = Query(default=None),
    origin_type: str | None = Query(default=None),
    delivery_mode: str | None = Query(default=None),
    delivery_state: str | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[OrderOut]:
    stmt = select(Order)
    if status_filter:
        stmt = stmt.where(Order.status == status_filter)
    if order_number is not None:
        stmt = stmt.where(Order.order_number == order_number)
    if customer_id is not None:
        stmt = stmt.where(Order.customer_id == customer_id)
    if payment_method:
        stmt = stmt.where(Order.payment_method == payment_method)
    if payment_condition:
        stmt = stmt.where(Order.payment_condition == payment_condition)
    if created_by_user_id is not None:
        stmt = stmt.where(Order.created_by_user_id == created_by_user_id)
    if sale_type:
        stmt = stmt.where(Order.sale_type == sale_type)
    if delivery_mode:
        stmt = stmt.where(Order.delivery_mode == delivery_mode)

    rows = list(db.scalars(stmt.order_by(Order.order_number.desc())).all())
    if not rows:
        return []

    order_ids = [o.id for o in rows]
    recs = list(
        db.scalars(select(AccountReceivable).where(AccountReceivable.order_id.in_(order_ids))).all()
    )
    recs_by_order: dict[uuid.UUID, list[AccountReceivable]] = {}
    for r in recs:
        if r.order_id:
            recs_by_order.setdefault(r.order_id, []).append(r)

    deliveries = list(db.scalars(select(Delivery).where(Delivery.order_id.in_(order_ids))).all())
    deliv_by_order = {d.order_id: d for d in deliveries}

    user_ids = {o.created_by_user_id for o in rows if o.created_by_user_id is not None}
    user_map = (
        {u.id: u.full_name for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()}
        if user_ids
        else {}
    )

    out: list[OrderOut] = []
    q_norm = search.strip().lower() if search else None
    for o in rows:
        o_date = o.created_at.date()
        if start_date and o_date < start_date:
            continue
        if end_date and o_date > end_date:
            continue
        if product_id and not any(it.product_id == product_id for it in o.items):
            continue
        if origin_type and not any(it.origin_type == origin_type for it in o.items):
            continue
        if min_qty is not None:
            tot_q = sum((it.quantity for it in o.items), Decimal("0.000"))
            if tot_q < min_qty:
                continue

        serialized = _serialize_order(
            o,
            recs=recs_by_order.get(o.id, []),
            delivery=deliv_by_order.get(o.id),
            user_name=user_map.get(o.created_by_user_id) if o.created_by_user_id else None,
        )

        if payment_status and serialized.payment_status != payment_status:
            continue
        if delivery_state == "pending" and serialized.delivery_status not in (
            "pendente",
            "em_preparacao",
            "pronto",
            "saiu_entrega",
        ):
            continue
        if delivery_state == "done" and serialized.delivery_status != "entregue":
            continue
        if q_norm:
            haystack = f"{serialized.order_number} {serialized.customer_name or ''}".lower()
            if q_norm not in haystack:
                continue

        out.append(serialized)
    return out


@sales_router.get(
    "/orders/{order_id}/history",
    dependencies=[Depends(require_permissions("orders:read"))],
)
def get_order_history(order_id: uuid.UUID, db: Session = Depends(get_db)) -> list[dict]:
    logs = list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.entity_type == "order", AuditLog.entity_id == str(order_id))
            .order_by(AuditLog.created_at.desc())
        ).all()
    )
    return [
        {
            "id": str(lg.id),
            "action": lg.action,
            "old_values": lg.old_values,
            "new_values": lg.new_values,
            "reason": lg.reason,
            "created_at": lg.created_at.isoformat(),
        }
        for lg in logs
    ]


@sales_router.post(
    "/orders",
    response_model=OrderOut,
    status_code=status.HTTP_201_CREATED,
)
def create_order(
    payload: OrderCreateIn,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("orders:create")),
) -> OrderOut:
    """Registra venda/pedido integrando estoque, entrega e contas a receber em 1 transação."""
    req_hash = compute_request_hash(payload.model_dump(mode="json"))
    replay = get_idempotent_response(
        db,
        idempotency_key=idempotency_key,
        endpoint="/sales/orders",
        user_id=actor.id,
        request_hash=req_hash,
    )
    if replay is not None:
        return OrderOut.model_validate(replay.response_body)

    customer = db.scalar(select(Customer).where(Customer.id == payload.customer_id))
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cliente não encontrado.")

    settings = db.scalar(select(CompanySettings).where(CompanySettings.singleton_key == "default"))
    deduction_trigger = settings.stock_deduction_trigger if settings else "on_dispatch"

    next_num = (db.scalar(select(func.coalesce(func.max(Order.order_number), 0))) or 0) + 1
    subtotal_all = Decimal("0.00")
    item_models: list[OrderItem] = []

    for it in payload.items:
        prod = db.scalar(select(Product).where(Product.id == it.product_id))
        if prod is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Produto {it.product_id} não encontrado.",
            )
        price = (
            it.unit_price
            if it.unit_price is not None
            else _resolve_unit_price(
                db,
                customer_id=customer.id,
                product=prod,
                sale_type=payload.sale_type,
                quantity=it.quantity,
            )
        )
        line_sub = max(
            Decimal("0.00"),
            ((it.quantity * price) - it.discount_amount).quantize(Decimal("0.01")),
        )
        subtotal_all += line_sub
        cost_val, cost_conf = _resolve_cost_snapshot(db, product=prod, origin_type=it.origin_type)
        item_models.append(
            OrderItem(
                product_id=prod.id,
                origin_type=it.origin_type,
                quantity=it.quantity,
                unit_price=price,
                discount_amount=it.discount_amount,
                subtotal=line_sub,
                unit_cost_snapshot=cost_val,
                cost_confidence=cost_conf,
            )
        )

    total_amount = max(
        Decimal("0.00"), (subtotal_all - payload.discount_amount).quantize(Decimal("0.01"))
    )
    initial_status = (
        "entregue" if payload.delivery_mode == "pickup" and payload.paid_now else "confirmado"
    )

    order = Order(
        order_number=next_num,
        customer_id=customer.id,
        sale_type=payload.sale_type,
        channel=payload.channel,
        delivery_mode=payload.delivery_mode,
        status=initial_status,
        payment_condition=payload.payment_condition,
        payment_method=payload.payment_method,
        due_date=payload.due_date or date.today(),
        expected_delivery_at=payload.expected_delivery_at,
        delivery_address=payload.delivery_address or customer.address,
        discount_amount=payload.discount_amount,
        subtotal_amount=subtotal_all,
        total_amount=total_amount,
        stock_state="none",
        is_recurring=payload.is_recurring,
        created_by_user_id=actor.id,
        notes=payload.notes,
        items=item_models,
    )
    db.add(order)
    db.flush()

    # 1. Estoque conforme regra configurada ou retirada imediata no balcão
    should_deduct_now = deduction_trigger == "on_confirmation" or payload.delivery_mode == "pickup"
    if should_deduct_now:
        _deduct_order_stock(
            db,
            order=order,
            actor=actor,
            allow_negative_override=payload.allow_negative_override,
        )
    elif settings is None or settings.auto_reserve_on_confirmation:
        for item in order.items:
            prod = db.scalar(select(Product).where(Product.id == item.product_id))
            if prod:
                reserve_stock(
                    db,
                    product=prod,
                    origin_type=item.origin_type,
                    quantity=item.quantity,
                    actor=actor,
                    allow_negative_override=payload.allow_negative_override,
                )
        order.stock_state = "reserved"

    # 2. Logística: cria entrega pendente quando delivery_mode == delivery
    if payload.delivery_mode == "delivery":
        db.add(
            Delivery(
                order_id=order.id,
                address=order.delivery_address,
                region=customer.neighborhood,
                scheduled_at=payload.expected_delivery_at,
                status="pendente",
            )
        )

    # 3. Financeiro: cria contas a receber (parcelas) e só entra no caixa se paid_now=True
    installments = payload.installments if payload.payment_condition == "parcelado" else 1
    part_val = (total_amount / installments).quantize(Decimal("0.01"))
    base_due = payload.due_date or date.today()
    first_rec: AccountReceivable | None = None

    for idx in range(1, installments + 1):
        amt = part_val if idx < installments else (total_amount - part_val * (installments - 1))
        due_dt = base_due.fromordinal(base_due.toordinal() + (idx - 1) * 30)
        rec = AccountReceivable(
            order_id=order.id,
            customer_id=customer.id,
            installment_no=idx,
            description=f"Pedido #{order.order_number} ({idx}/{installments})",
            issue_date=date.today(),
            due_date=due_dt,
            payment_method=payload.payment_method,
            original_amount=amt,
            paid_amount=Decimal("0.00"),
            status="aberta",
        )
        db.add(rec)
        if idx == 1:
            first_rec = rec
    db.flush()

    if payload.paid_now and first_rec is not None and total_amount > Decimal("0.00"):
        acc = (
            db.scalar(
                select(FinancialAccount).where(FinancialAccount.id == payload.financial_account_id)
            )
            if payload.financial_account_id
            else db.scalar(select(FinancialAccount).where(FinancialAccount.is_active.is_(True)))
        )
        if acc is not None:
            settle_val = total_amount if installments == 1 else first_rec.original_amount
            first_rec.paid_amount = settle_val
            first_rec.status = "recebida"
            first_rec.last_settled_at = datetime.now(UTC)
            acc.current_balance = acc.current_balance + settle_val
            db.add(
                FinancialTransaction(
                    account_id=acc.id,
                    direction="inflow",
                    amount=settle_val,
                    payment_method=payload.payment_method,
                    description=f"Recebimento Pedido #{order.order_number}",
                    reference_type="account_receivable",
                    reference_id=str(first_rec.id),
                    created_by_user_id=actor.id,
                )
            )

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="order",
        entity_id=order.id,
        action="create",
        new_values={
            "order_number": order.order_number,
            "total": str(order.total_amount),
            "stock_state": order.stock_state,
        },
        ip_address=get_client_ip(request),
    )

    out = _serialize_order(order, db=db)
    save_idempotent_response(
        db,
        idempotency_key=idempotency_key,
        endpoint="/sales/orders",
        user_id=actor.id,
        request_hash=req_hash,
        response_status=201,
        response_body=out.model_dump(mode="json"),
    )
    db.commit()
    return out


@sales_router.patch("/orders/{order_id}/status", response_model=OrderOut)
def update_order_status(
    order_id: uuid.UUID,
    payload: OrderStatusIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("orders:update")),
) -> OrderOut:
    order = db.scalar(select(Order).where(Order.id == order_id))
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pedido não encontrado.")
    if order.status == "cancelado":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pedido cancelado não pode alterar de status.",
        )

    old_status = order.status
    order.status = payload.status
    now = datetime.now(UTC)

    if payload.status == "confirmado" and order.stock_state == "none":
        settings = db.scalar(select(CompanySettings))
        deduction_trigger = settings.stock_deduction_trigger if settings else "on_dispatch"
        if deduction_trigger == "on_confirmation" or order.delivery_mode == "pickup":
            _deduct_order_stock(db, order=order, actor=actor, allow_negative_override=True)
        elif settings is None or settings.auto_reserve_on_confirmation:
            for item in order.items:
                prod = db.scalar(select(Product).where(Product.id == item.product_id))
                if prod:
                    reserve_stock(
                        db,
                        product=prod,
                        origin_type=item.origin_type,
                        quantity=item.quantity,
                        actor=actor,
                        allow_negative_override=True,
                    )
            order.stock_state = "reserved"

    if payload.status in ("saiu_entrega", "entregue") and order.stock_state != "deducted":
        _deduct_order_stock(db, order=order, actor=actor, allow_negative_override=True)

    delivery = db.scalar(select(Delivery).where(Delivery.order_id == order.id))
    if order.delivery_mode == "delivery":
        if delivery is None:
            delivery = Delivery(
                order_id=order.id,
                address=order.delivery_address,
                region=order.customer.neighborhood if order.customer else None,
                scheduled_at=order.expected_delivery_at,
                status="pendente",
            )
            db.add(delivery)
        if payload.status in ("recebido", "aguardando_confirmacao", "confirmado"):
            delivery.status = "pendente"
        elif payload.status == "em_preparacao":
            delivery.status = "em_preparacao"
            delivery.prep_started_at = delivery.prep_started_at or now
        elif payload.status == "pronto":
            delivery.status = "pronto"
            delivery.prep_started_at = delivery.prep_started_at or now
        elif payload.status == "saiu_entrega":
            delivery.status = "saiu_entrega"
            delivery.prep_started_at = delivery.prep_started_at or delivery.created_at or now
            delivery.dispatched_at = delivery.dispatched_at or now
        elif payload.status == "entregue":
            delivery.status = "entregue"
            delivery.prep_started_at = delivery.prep_started_at or delivery.created_at or now
            delivery.dispatched_at = delivery.dispatched_at or now
            delivery.delivered_at = delivery.delivered_at or now
            if delivery.scheduled_at:
                sched = (
                    delivery.scheduled_at
                    if delivery.scheduled_at.tzinfo
                    else delivery.scheduled_at.replace(tzinfo=UTC)
                )
                delivery.is_on_time = delivery.delivered_at <= sched
            else:
                delivery.is_on_time = True
        elif payload.status == "reprogramado":
            delivery.status = "reprogramado"

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="order",
        entity_id=order.id,
        action="status_change",
        old_values={"status": old_status},
        new_values={"status": order.status},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return _serialize_order(order, delivery=delivery, db=db)


@sales_router.post("/orders/{order_id}/cancel", response_model=OrderOut)
def cancel_order(
    order_id: uuid.UUID,
    payload: OrderCancelIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("orders:cancel")),
) -> OrderOut:
    """Cancela venda com justificativa, estorna estoque/reserva e cancela títulos em aberto."""
    order = db.scalar(select(Order).where(Order.id == order_id))
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pedido não encontrado.")
    if order.status == "cancelado":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Pedido já está cancelado."
        )

    if order.stock_state == "reserved":
        for item in order.items:
            release_reservation(
                db,
                product_id=item.product_id,
                origin_type=item.origin_type,
                quantity=item.quantity,
            )
        order.stock_state = "reversed"
    elif order.stock_state == "deducted":
        for item in order.items:
            prod = db.scalar(select(Product).where(Product.id == item.product_id))
            if prod:
                apply_stock_movement(
                    db,
                    product=prod,
                    origin_type=item.origin_type,
                    movement_type="sale_return",
                    quantity_delta=item.quantity,
                    unit_cost=item.unit_cost_snapshot,
                    reference_type="order_cancel",
                    reference_id=order.id,
                    actor=actor,
                    notes=f"Estorno cancelamento Pedido #{order.order_number}: {payload.reason}",
                )
        order.stock_state = "reversed"

    receivables = db.scalars(
        select(AccountReceivable).where(
            AccountReceivable.order_id == order.id,
            AccountReceivable.status.in_(["aberta", "parcial"]),
        )
    ).all()
    for rec in receivables:
        rec.status = "cancelada"

    deliveries = db.scalars(select(Delivery).where(Delivery.order_id == order.id)).all()
    for d in deliveries:
        if d.status != "entregue":
            d.status = "cancelada"

    order.status = "cancelado"
    order.cancel_reason = payload.reason.strip()
    order.cancelled_at = datetime.now(UTC)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="order",
        entity_id=order.id,
        action="cancel",
        new_values={"status": "cancelado", "stock_state": order.stock_state},
        reason=order.cancel_reason,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(order)
    return _serialize_order(order, db=db)
