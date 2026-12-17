import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class FinancialAccount(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Contas bancárias, caixa físico e carteiras digitais."""

    __tablename__ = "financial_accounts"

    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    account_type: Mapped[str] = mapped_column(
        String(32), default="caixa_fisico", nullable=False
    )  # banco | caixa_fisico | conta_digital | outros
    initial_balance: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    current_balance: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class ExpenseCategory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Categorias personalizáveis de despesas com classificação fixa/variável e direta/indireta."""

    __tablename__ = "expense_categories"

    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    cost_behavior: Mapped[str] = mapped_column(
        String(24), default="variable", nullable=False
    )  # fixed | variable
    cost_nature: Mapped[str] = mapped_column(
        String(24), default="indirect", nullable=False
    )  # direct | indirect
    is_system: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class AccountReceivable(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Títulos a receber originados por vendas ou lançamentos manuais."""

    __tablename__ = "accounts_receivable"

    order_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("orders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("customers.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    installment_no: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    issue_date: Mapped[date] = mapped_column(Date, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    payment_method: Mapped[str] = mapped_column(String(32), default="pix", nullable=False)
    original_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    paid_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    interest_or_discount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(24), default="aberta", nullable=False, index=True
    )  # aberta | parcial | recebida | cancelada
    last_settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    customer = relationship("Customer", lazy="selectin")


class AccountPayable(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Contas a pagar de fornecedores ou despesas operacionais (OPEX)."""

    __tablename__ = "accounts_payable"

    supplier_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("suppliers.id", ondelete="SET NULL"),
        nullable=True,
    )
    purchase_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("purchases.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    expense_category_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("expense_categories.id", ondelete="SET NULL"),
        nullable=True,
    )
    cost_center: Mapped[str] = mapped_column(String(64), default="Operacional", nullable=False)
    beneficiary_name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(String(220), nullable=False)
    issue_date: Mapped[date] = mapped_column(Date, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    original_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    paid_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(24), default="aberta", nullable=False, index=True
    )  # aberta | parcial | paga | cancelada
    last_paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    document_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)

    category: Mapped["ExpenseCategory | None"] = relationship(lazy="selectin")


class FinancialTransaction(UUIDPrimaryKeyMixin, Base):
    """Movimentação financeira REALIZADA que altera o saldo de caixa/banco."""

    __tablename__ = "financial_transactions"

    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("financial_accounts.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    direction: Mapped[str] = mapped_column(String(16), nullable=False)  # inflow | outflow
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
        index=True,
    )
    payment_method: Mapped[str] = mapped_column(String(32), default="pix", nullable=False)
    description: Mapped[str] = mapped_column(String(220), nullable=False)
    expense_category_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("expense_categories.id", ondelete="SET NULL"),
        nullable=True,
    )
    reference_type: Mapped[str] = mapped_column(String(48), nullable=False)
    reference_id: Mapped[str] = mapped_column(String(64), nullable=False)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    account: Mapped["FinancialAccount"] = relationship(lazy="selectin")
    category: Mapped["ExpenseCategory | None"] = relationship(lazy="selectin")
