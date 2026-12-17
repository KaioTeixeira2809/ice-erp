from sqlalchemy import Boolean, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Customer(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Cadastro central de clientes e classificação comercial."""

    __tablename__ = "customers"

    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    document_number: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    customer_type: Mapped[str] = mapped_column(
        String(40),
        default="consumidor_final",
        nullable=False,
        index=True,
    )  # consumidor_final | mercado_mercearia | bar_restaurante | distribuidor | evento | outros
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    whatsapp: Mapped[str | None] = mapped_column(String(32), nullable=True)
    email: Mapped[str | None] = mapped_column(String(160), nullable=True)
    address: Mapped[str | None] = mapped_column(String(220), nullable=True)
    neighborhood: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    location_reference: Mapped[str | None] = mapped_column(String(200), nullable=True)
    default_payment_condition: Mapped[str] = mapped_column(
        String(40), default="a_vista", nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
