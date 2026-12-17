import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Order(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Pedido e Venda integrada (comercial -> estoque -> logística -> financeiro)."""

    __tablename__ = "orders"

    order_number: Mapped[int] = mapped_column(Integer, unique=True, nullable=False, index=True)
    customer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("customers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    sale_type: Mapped[str] = mapped_column(
        String(32), default="varejo", nullable=False
    )  # varejo | atacado | distribuicao | evento | recorrente | encomenda
    channel: Mapped[str] = mapped_column(
        String(32), default="balcao", nullable=False
    )  # balcao | whatsapp | entrega_rota | portal
    delivery_mode: Mapped[str] = mapped_column(
        String(24), default="delivery", nullable=False
    )  # pickup | delivery
    # recebido | aguardando_confirmacao | confirmado | em_preparacao | pronto |
    # saiu_entrega | entregue | parcialmente_atendido | reprogramado | cancelado
    status: Mapped[str] = mapped_column(
        String(32), default="confirmado", nullable=False, index=True
    )
    payment_condition: Mapped[str] = mapped_column(
        String(32), default="a_vista", nullable=False
    )  # a_vista | a_prazo | parcelado
    payment_method: Mapped[str] = mapped_column(
        String(32), default="pix", nullable=False
    )  # dinheiro | pix | cartao_debito | cartao_credito | boleto | transferencia
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    expected_delivery_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    delivery_address: Mapped[str | None] = mapped_column(String(240), nullable=True)
    discount_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    subtotal_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    total_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    stock_state: Mapped[str] = mapped_column(
        String(24), default="none", nullable=False
    )  # none | reserved | deducted | reversed
    is_recurring: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    cancel_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    customer = relationship("Customer", lazy="selectin")
    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class OrderItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "order_items"

    order_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    origin_type: Mapped[str] = mapped_column(
        String(32), default="own_production", nullable=False
    )  # own_production | third_party
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    discount_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    unit_cost_snapshot: Mapped[Decimal] = mapped_column(
        Numeric(14, 4), default=Decimal("0.0000"), nullable=False
    )
    cost_confidence: Mapped[str] = mapped_column(
        String(24), default="estimated", nullable=False
    )  # measured | partial | estimated

    order: Mapped["Order"] = relationship(back_populates="items")
    product = relationship("Product", lazy="selectin")
