import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.finance.models import (
    AccountPayable,
    AccountReceivable,
    ExpenseCategory,
    FinancialAccount,
    FinancialTransaction,
)
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User

finance_router = APIRouter(prefix="/finance", tags=["Financeiro e Fluxo de Caixa"])


class AccountIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    account_type: str = "banco"
    initial_balance: Decimal = Decimal("0.00")


class AccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    account_type: str
    initial_balance: Decimal
    current_balance: Decimal
    is_active: bool


class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    cost_behavior: str = "variable"
    cost_nature: str = "indirect"


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    cost_behavior: str
    cost_nature: str


class ReceivableOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    order_id: uuid.UUID | None = None
    customer_id: uuid.UUID | None = None
    customer_name: str | None = None
    installment_no: int
    description: str
    issue_date: date
    due_date: date
    payment_method: str
    original_amount: Decimal
    paid_amount: Decimal
    remaining_amount: Decimal
    status: str


class PayableIn(BaseModel):
    beneficiary_name: str = Field(min_length=2, max_length=160)
    description: str = Field(min_length=2, max_length=220)
    expense_category_id: uuid.UUID | None = None
    cost_center: str = "Operacional"
    due_date: date
    original_amount: Decimal = Field(gt=0)
    document_ref: str | None = None


class PayableOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    beneficiary_name: str
    description: str
    expense_category_id: uuid.UUID | None = None
    category_name: str | None = None
    cost_center: str
    issue_date: date
    due_date: date
    original_amount: Decimal
    paid_amount: Decimal
    remaining_amount: Decimal
    status: str


class SettleIn(BaseModel):
    account_id: uuid.UUID
    amount: Decimal = Field(gt=0)
    payment_method: str = "pix"
    notes: str | None = None


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    account_id: uuid.UUID
    account_name: str | None = None
    direction: str
    amount: Decimal
    occurred_at: datetime
    payment_method: str
    description: str
    reference_type: str


class CashflowSummaryOut(BaseModel):
    total_available_balance: Decimal
    realized_inflows: Decimal
    realized_outflows: Decimal
    net_realized_cashflow: Decimal
    open_receivables: Decimal
    overdue_receivables: Decimal
    open_payables: Decimal
    overdue_payables: Decimal
    projected_balance: Decimal


@finance_router.get(
    "/accounts",
    response_model=list[AccountOut],
    dependencies=[Depends(require_permissions("finance:read"))],
)
def list_accounts(db: Session = Depends(get_db)) -> list[FinancialAccount]:
    return list(db.scalars(select(FinancialAccount).order_by(FinancialAccount.name)).all())


@finance_router.post("/accounts", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(
    payload: AccountIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("finance:manage")),
) -> FinancialAccount:
    acc = FinancialAccount(
        name=payload.name.strip(),
        account_type=payload.account_type,
        initial_balance=payload.initial_balance,
        current_balance=payload.initial_balance,
    )
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return acc


@finance_router.get(
    "/expense-categories",
    response_model=list[CategoryOut],
    dependencies=[Depends(require_permissions("finance:read"))],
)
def list_expense_categories(db: Session = Depends(get_db)) -> list[ExpenseCategory]:
    return list(db.scalars(select(ExpenseCategory).order_by(ExpenseCategory.name)).all())


@finance_router.post(
    "/expense-categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED
)
def create_expense_category(
    payload: CategoryIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("finance:manage")),
) -> ExpenseCategory:
    cat = ExpenseCategory(**payload.model_dump())
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


@finance_router.get(
    "/receivables",
    response_model=list[ReceivableOut],
    dependencies=[Depends(require_permissions("finance:read"))],
)
def list_receivables(db: Session = Depends(get_db)) -> list[ReceivableOut]:
    rows = list(
        db.scalars(select(AccountReceivable).order_by(AccountReceivable.due_date.asc())).all()
    )
    return [
        ReceivableOut(
            id=r.id,
            order_id=r.order_id,
            customer_id=r.customer_id,
            customer_name=r.customer.name if r.customer else None,
            installment_no=r.installment_no,
            description=r.description,
            issue_date=r.issue_date,
            due_date=r.due_date,
            payment_method=r.payment_method,
            original_amount=r.original_amount,
            paid_amount=r.paid_amount,
            remaining_amount=max(Decimal("0.00"), r.original_amount - r.paid_amount),
            status=r.status,
        )
        for r in rows
    ]


@finance_router.post("/receivables/{receivable_id}/settle", response_model=ReceivableOut)
def settle_receivable(
    receivable_id: uuid.UUID,
    payload: SettleIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("finance:manage")),
) -> ReceivableOut:
    """Baixa total ou parcial de conta a receber, gerando entrada efetiva no caixa."""
    rec = db.scalar(select(AccountReceivable).where(AccountReceivable.id == receivable_id))
    if rec is None or rec.status == "cancelada":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Título indisponível.")
    remaining = rec.original_amount - rec.paid_amount
    if payload.amount > remaining:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Valor excede o saldo em aberto (R$ {remaining}).",
        )
    acc = db.scalar(select(FinancialAccount).where(FinancialAccount.id == payload.account_id))
    if acc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conta não encontrada.")

    rec.paid_amount = rec.paid_amount + payload.amount
    rec.status = "recebida" if rec.paid_amount >= rec.original_amount else "parcial"
    rec.last_settled_at = datetime.now(UTC)
    acc.current_balance = acc.current_balance + payload.amount

    db.add(
        FinancialTransaction(
            account_id=acc.id,
            direction="inflow",
            amount=payload.amount,
            payment_method=payload.payment_method,
            description=f"Recebimento: {rec.description}",
            reference_type="account_receivable",
            reference_id=str(rec.id),
            created_by_user_id=actor.id,
            notes=payload.notes,
        )
    )
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="account_receivable",
        entity_id=rec.id,
        action="settle",
        new_values={"paid_amount": str(rec.paid_amount), "status": rec.status},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(rec)
    return ReceivableOut(
        id=rec.id,
        order_id=rec.order_id,
        customer_id=rec.customer_id,
        customer_name=rec.customer.name if rec.customer else None,
        installment_no=rec.installment_no,
        description=rec.description,
        issue_date=rec.issue_date,
        due_date=rec.due_date,
        payment_method=rec.payment_method,
        original_amount=rec.original_amount,
        paid_amount=rec.paid_amount,
        remaining_amount=max(Decimal("0.00"), rec.original_amount - rec.paid_amount),
        status=rec.status,
    )


@finance_router.get(
    "/payables",
    response_model=list[PayableOut],
    dependencies=[Depends(require_permissions("finance:read"))],
)
def list_payables(db: Session = Depends(get_db)) -> list[PayableOut]:
    rows = list(db.scalars(select(AccountPayable).order_by(AccountPayable.due_date.asc())).all())
    return [
        PayableOut(
            id=p.id,
            beneficiary_name=p.beneficiary_name,
            description=p.description,
            expense_category_id=p.expense_category_id,
            category_name=p.category.name if p.category else None,
            cost_center=p.cost_center,
            issue_date=p.issue_date,
            due_date=p.due_date,
            original_amount=p.original_amount,
            paid_amount=p.paid_amount,
            remaining_amount=max(Decimal("0.00"), p.original_amount - p.paid_amount),
            status=p.status,
        )
        for p in rows
    ]


@finance_router.post("/payables", response_model=PayableOut, status_code=status.HTTP_201_CREATED)
def create_payable(
    payload: PayableIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("finance:manage")),
) -> PayableOut:
    p = AccountPayable(**payload.model_dump(), issue_date=date.today(), status="aberta")
    db.add(p)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="account_payable",
        entity_id=p.id,
        action="create",
        new_values={"description": p.description, "amount": str(p.original_amount)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(p)
    return PayableOut(
        id=p.id,
        beneficiary_name=p.beneficiary_name,
        description=p.description,
        expense_category_id=p.expense_category_id,
        category_name=p.category.name if p.category else None,
        cost_center=p.cost_center,
        issue_date=p.issue_date,
        due_date=p.due_date,
        original_amount=p.original_amount,
        paid_amount=p.paid_amount,
        remaining_amount=p.original_amount,
        status=p.status,
    )


@finance_router.post("/payables/{payable_id}/settle", response_model=PayableOut)
def settle_payable(
    payable_id: uuid.UUID,
    payload: SettleIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("finance:manage")),
) -> PayableOut:
    """Registra pagamento efetivo (total ou parcial) baixando o saldo da conta escolhida."""
    p = db.scalar(select(AccountPayable).where(AccountPayable.id == payable_id))
    if p is None or p.status == "cancelada":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conta indisponível.")
    remaining = p.original_amount - p.paid_amount
    if payload.amount > remaining:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Valor excede o saldo em aberto (R$ {remaining}).",
        )
    acc = db.scalar(select(FinancialAccount).where(FinancialAccount.id == payload.account_id))
    if acc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conta não encontrada.")

    p.paid_amount = p.paid_amount + payload.amount
    p.status = "paga" if p.paid_amount >= p.original_amount else "parcial"
    p.last_paid_at = datetime.now(UTC)
    acc.current_balance = acc.current_balance - payload.amount

    db.add(
        FinancialTransaction(
            account_id=acc.id,
            direction="outflow",
            amount=payload.amount,
            payment_method=payload.payment_method,
            description=f"Pagamento: {p.description}",
            expense_category_id=p.expense_category_id,
            reference_type="account_payable",
            reference_id=str(p.id),
            created_by_user_id=actor.id,
            notes=payload.notes,
        )
    )
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="account_payable",
        entity_id=p.id,
        action="settle",
        new_values={"paid_amount": str(p.paid_amount), "status": p.status},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(p)
    return PayableOut(
        id=p.id,
        beneficiary_name=p.beneficiary_name,
        description=p.description,
        expense_category_id=p.expense_category_id,
        category_name=p.category.name if p.category else None,
        cost_center=p.cost_center,
        issue_date=p.issue_date,
        due_date=p.due_date,
        original_amount=p.original_amount,
        paid_amount=p.paid_amount,
        remaining_amount=max(Decimal("0.00"), p.original_amount - p.paid_amount),
        status=p.status,
    )


@finance_router.get(
    "/transactions",
    response_model=list[TransactionOut],
    dependencies=[Depends(require_permissions("finance:read"))],
)
def list_transactions(db: Session = Depends(get_db)) -> list[TransactionOut]:
    rows = list(
        db.scalars(
            select(FinancialTransaction).order_by(FinancialTransaction.occurred_at.desc())
        ).all()
    )
    return [
        TransactionOut(
            id=t.id,
            account_id=t.account_id,
            account_name=t.account.name if t.account else None,
            direction=t.direction,
            amount=t.amount,
            occurred_at=t.occurred_at,
            payment_method=t.payment_method,
            description=t.description,
            reference_type=t.reference_type,
        )
        for t in rows
    ]


@finance_router.get(
    "/cashflow-summary",
    response_model=CashflowSummaryOut,
    dependencies=[Depends(require_permissions("finance:read"))],
)
def cashflow_summary(db: Session = Depends(get_db)) -> CashflowSummaryOut:
    today = date.today()
    accounts = list(
        db.scalars(select(FinancialAccount).where(FinancialAccount.is_active.is_(True))).all()
    )
    total_balance = sum((a.current_balance for a in accounts), Decimal("0.00"))

    txs = list(db.scalars(select(FinancialTransaction)).all())
    inflows = sum((t.amount for t in txs if t.direction == "inflow"), Decimal("0.00"))
    outflows = sum((t.amount for t in txs if t.direction == "outflow"), Decimal("0.00"))

    recs = list(
        db.scalars(
            select(AccountReceivable).where(AccountReceivable.status.in_(["aberta", "parcial"]))
        ).all()
    )
    open_rec = sum((r.original_amount - r.paid_amount for r in recs), Decimal("0.00"))
    over_rec = sum(
        (r.original_amount - r.paid_amount for r in recs if r.due_date < today),
        Decimal("0.00"),
    )

    pays = list(
        db.scalars(
            select(AccountPayable).where(AccountPayable.status.in_(["aberta", "parcial"]))
        ).all()
    )
    open_pay = sum((p.original_amount - p.paid_amount for p in pays), Decimal("0.00"))
    over_pay = sum(
        (p.original_amount - p.paid_amount for p in pays if p.due_date < today),
        Decimal("0.00"),
    )

    return CashflowSummaryOut(
        total_available_balance=total_balance,
        realized_inflows=inflows,
        realized_outflows=outflows,
        net_realized_cashflow=inflows - outflows,
        open_receivables=open_rec,
        overdue_receivables=over_rec,
        open_payables=open_pay,
        overdue_payables=over_pay,
        projected_balance=total_balance + open_rec - open_pay,
    )
