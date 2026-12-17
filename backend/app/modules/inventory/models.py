import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class StorageLocation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Locais físicos de armazenagem (câmara fria própria, freezer revenda, depósito)."""

    __tablename__ = "storage_locations"

    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    location_type: Mapped[str] = mapped_column(
        String(32), default="cold_room", nullable=False
    )  # cold_room | freezer | warehouse
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class InventoryBalance(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Saldo atual segmentado obrigatoriamente por produto + origem + local."""

    __tablename__ = "inventory_balances"
    __table_args__ = (
        UniqueConstraint(
            "product_id",
            "origin_type",
            "storage_location_id",
            name="uq_inventory_product_origin_loc",
        ),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    origin_type: Mapped[str] = mapped_column(
        String(32), default="own_production", nullable=False, index=True
    )  # own_production | third_party | supply
    storage_location_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("storage_locations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    quantity_on_hand: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    quantity_reserved: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    avg_unit_cost: Mapped[Decimal] = mapped_column(
        Numeric(14, 4), default=Decimal("0.0000"), nullable=False
    )

    product = relationship("Product", lazy="selectin")
    location = relationship("StorageLocation", lazy="selectin")


class InventoryMovement(UUIDPrimaryKeyMixin, Base):
    """Histórico imutável de entradas, saídas, reservas e estornos."""

    __tablename__ = "inventory_movements"

    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    storage_location_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("storage_locations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    origin_type: Mapped[str] = mapped_column(String(32), nullable=False)
    # production_in | purchase_in | sale_out | sale_return | production_consume | loss_out
    movement_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    quantity_delta: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    balance_after: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(
        Numeric(14, 4), default=Decimal("0.0000"), nullable=False
    )
    batch_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reference_type: Mapped[str] = mapped_column(String(48), nullable=False)
    reference_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    negative_override: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
        index=True,
    )

    product = relationship("Product", lazy="selectin")


class InventoryCount(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Inventário físico para conferência e conciliação do saldo do sistema."""

    __tablename__ = "inventory_counts"

    storage_location_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("storage_locations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    counted_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(String(24), default="reconciled", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    items: Mapped[list["InventoryCountItem"]] = relationship(
        back_populates="count",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class InventoryCountItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "inventory_count_items"

    count_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("inventory_counts.id", ondelete="CASCADE"),
        nullable=False,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    origin_type: Mapped[str] = mapped_column(String(32), nullable=False)
    system_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    physical_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    divergence: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)

    count: Mapped["InventoryCount"] = relationship(back_populates="items")
