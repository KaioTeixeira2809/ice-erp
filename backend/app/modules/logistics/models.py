import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Vehicle(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "vehicles"

    name: Mapped[str] = mapped_column(String(100), nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    plate: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    capacity_kg: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), default=Decimal("500.00"), nullable=False
    )
    avg_km_per_liter: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    current_km: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="ativo", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class VehicleExpenseLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "vehicle_expense_logs"

    vehicle_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("vehicles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    log_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # abastecimento | oleo | pneus | manutencao | seguro | documentacao
    log_date: Mapped[date] = mapped_column(Date, nullable=False)
    odometer_km: Mapped[int] = mapped_column(Integer, nullable=False)
    liters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    cost_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    vehicle: Mapped["Vehicle"] = relationship(lazy="selectin")


class Delivery(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Entrega vinculada a um pedido, separando tempo de preparação vs deslocamento."""

    __tablename__ = "deliveries"

    order_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    vehicle_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("vehicles.id", ondelete="SET NULL"),
        nullable=True,
    )
    driver_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("employees.id", ondelete="SET NULL"),
        nullable=True,
    )
    address: Mapped[str | None] = mapped_column(String(240), nullable=True)
    region: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    prep_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), default="pendente", nullable=False, index=True
    )  # pendente | em_preparacao | pronto | saiu_entrega | entregue | cancelada
    is_on_time: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    estimated_cost: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    proof_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    order = relationship("Order", lazy="selectin")
    vehicle: Mapped["Vehicle | None"] = relationship(lazy="selectin")
    driver = relationship("Employee", lazy="selectin")
