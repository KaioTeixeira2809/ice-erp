import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.crm.models import Customer
from app.modules.finance.models import AccountReceivable
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.sales.models import Order

crm_router = APIRouter(prefix="/crm", tags=["Clientes (CRM)"])


class CustomerCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    document_number: str | None = None
    customer_type: str = "consumidor_final"
    phone: str | None = None
    whatsapp: str | None = None
    email: str | None = None
    address: str | None = None
    neighborhood: str | None = None
    city: str | None = None
    location_reference: str | None = None
    default_payment_condition: str = "a_vista"
    notes: str | None = None


class CustomerUpdateIn(BaseModel):
    name: str | None = None
    document_number: str | None = None
    customer_type: str | None = None
    phone: str | None = None
    whatsapp: str | None = None
    email: str | None = None
    address: str | None = None
    neighborhood: str | None = None
    city: str | None = None
    location_reference: str | None = None
    default_payment_condition: str | None = None
    is_active: bool | None = None
    notes: str | None = None


class CustomerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    document_number: str | None = None
    customer_type: str
    phone: str | None = None
    whatsapp: str | None = None
    email: str | None = None
    address: str | None = None
    neighborhood: str | None = None
    city: str | None = None
    location_reference: str | None = None
    default_payment_condition: str
    is_active: bool
    notes: str | None = None
    created_at: datetime


class CustomerSummaryOut(CustomerOut):
    orders_count: int = 0
    total_spent: Decimal = Decimal("0.00")
    avg_ticket: Decimal = Decimal("0.00")
    last_purchase_at: datetime | None = None
    pending_receivable: Decimal = Decimal("0.00")
    overdue_receivable: Decimal = Decimal("0.00")
    alert_flag: str | None = None


@crm_router.get(
    "/customers",
    response_model=list[CustomerSummaryOut],
    dependencies=[Depends(require_permissions("customers:read"))],
)
def list_customers(
    search: str | None = Query(default=None),
    customer_type: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[CustomerSummaryOut]:
    stmt = select(Customer)
    if customer_type:
        stmt = stmt.where(Customer.customer_type == customer_type)
    if search:
        like = f"%{search.strip()}%"
        stmt = stmt.where(Customer.name.ilike(like) | Customer.neighborhood.ilike(like))
    customers = list(db.scalars(stmt.order_by(Customer.name)).all())

    orders = list(db.scalars(select(Order).where(Order.status != "cancelado")).all())
    receivables = list(
        db.scalars(
            select(AccountReceivable).where(AccountReceivable.status.in_(["aberta", "parcial"]))
        ).all()
    )

    today = date.today()
    now = datetime.now(UTC)
    orders_by_cust: dict[uuid.UUID, list[Order]] = {}
    for o in orders:
        orders_by_cust.setdefault(o.customer_id, []).append(o)

    rec_by_cust: dict[uuid.UUID, tuple[Decimal, Decimal]] = {}
    for r in receivables:
        if r.customer_id:
            open_val = r.original_amount - r.paid_amount
            pend, over = rec_by_cust.get(r.customer_id, (Decimal("0.00"), Decimal("0.00")))
            pend += open_val
            if r.due_date < today:
                over += open_val
            rec_by_cust[r.customer_id] = (pend, over)

    results: list[CustomerSummaryOut] = []
    for c in customers:
        cust_orders = orders_by_cust.get(c.id, [])
        total_spent = sum((o.total_amount for o in cust_orders), Decimal("0.00"))
        cnt = len(cust_orders)
        avg_ticket = (total_spent / cnt).quantize(Decimal("0.01")) if cnt else Decimal("0.00")
        last_dt = max((o.created_at for o in cust_orders), default=None)
        pend, over = rec_by_cust.get(c.id, (Decimal("0.00"), Decimal("0.00")))

        alert: str | None = None
        if over > Decimal("0.00"):
            alert = "inadimplente"
        elif last_dt is not None:
            dt_aware = last_dt if last_dt.tzinfo else last_dt.replace(tzinfo=UTC)
            if (now - dt_aware).days >= 21 and cnt >= 2:
                alert = "risco_churn"

        results.append(
            CustomerSummaryOut(
                **CustomerOut.model_validate(c).model_dump(),
                orders_count=cnt,
                total_spent=total_spent,
                avg_ticket=avg_ticket,
                last_purchase_at=last_dt,
                pending_receivable=pend,
                overdue_receivable=over,
                alert_flag=alert,
            )
        )
    return results


@crm_router.post(
    "/customers",
    response_model=CustomerOut,
    status_code=status.HTTP_201_CREATED,
)
def create_customer(
    payload: CustomerCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("customers:manage")),
) -> Customer:
    customer = Customer(**payload.model_dump())
    db.add(customer)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="customer",
        entity_id=customer.id,
        action="create",
        new_values={"name": customer.name, "type": customer.customer_type},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(customer)
    return customer


@crm_router.patch("/customers/{customer_id}", response_model=CustomerOut)
def update_customer(
    customer_id: uuid.UUID,
    payload: CustomerUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("customers:manage")),
) -> Customer:
    customer = db.scalar(select(Customer).where(Customer.id == customer_id))
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cliente não encontrado.")

    old_vals = {"name": customer.name, "is_active": customer.is_active}
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(customer, field, val)
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="customer",
        entity_id=customer.id,
        action="update",
        old_values=old_vals,
        new_values={"name": customer.name, "is_active": customer.is_active},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(customer)
    return customer
