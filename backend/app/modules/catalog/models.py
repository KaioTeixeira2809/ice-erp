import uuid
from decimal import Decimal

from sqlalchemy import Boolean, ForeignKey, Numeric, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ProductCategory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "product_categories"

    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)


class Product(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Cadastro central de produtos (gelo acabado, embalagens, insumos e materiais)."""

    __tablename__ = "products"

    category_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("product_categories.id", ondelete="SET NULL"),
        nullable=True,
    )
    sku: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False, index=True)
    item_type: Mapped[str] = mapped_column(
        String(32),
        default="finished_ice",
        nullable=False,
    )  # finished_ice | packaging | supply | operational
    unit: Mapped[str] = mapped_column(String(24), default="saco", nullable=False)
    weight_kg: Mapped[Decimal] = mapped_column(
        Numeric(10, 3), default=Decimal("0.000"), nullable=False
    )
    packaging_desc: Mapped[str | None] = mapped_column(String(100), nullable=True)
    estimated_cost: Mapped[Decimal] = mapped_column(
        Numeric(14, 4), default=Decimal("0.0000"), nullable=False
    )
    default_price: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    wholesale_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    distributor_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    min_suggested_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    min_stock: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    available_origins: Mapped[str] = mapped_column(
        String(40), default="both", nullable=False
    )  # own_production | third_party | both
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    category: Mapped["ProductCategory | None"] = relationship(lazy="selectin")


class CustomerCustomPrice(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Preços negociados específicos por cliente, produto e/ou modalidade."""

    __tablename__ = "customer_custom_prices"
    __table_args__ = (
        UniqueConstraint(
            "customer_id",
            "product_id",
            "sale_type",
            name="uq_customer_product_sale_type",
        ),
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("customers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sale_type: Mapped[str] = mapped_column(String(32), default="all", nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    min_quantity: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("1.000"), nullable=False
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
