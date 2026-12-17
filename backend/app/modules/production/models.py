import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Machine(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Equipamentos produtivos configuráveis sem assumir capacidade prévia irreal."""

    __tablename__ = "machines"

    name: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    machine_type: Mapped[str] = mapped_column(
        String(64), default="Fabricadora de Gelo", nullable=False
    )
    manufacturer: Mapped[str | None] = mapped_column(String(100), nullable=True)
    model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    serial_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    nominal_capacity_kg_day: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    cycle_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    power_kw: Mapped[Decimal | None] = mapped_column(Numeric(10, 3), nullable=True)
    acquired_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    investment_value: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    operational_status: Mapped[str] = mapped_column(
        String(32), default="ativa", nullable=False
    )  # ativa | manutencao | parada | inativa
    operating_hours_desc: Mapped[str | None] = mapped_column(String(100), nullable=True)
    location: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class MachineMaintenance(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "machine_maintenances"

    machine_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("machines.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    maintenance_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # preventiva | corretiva | inspecao | falha
    description: Mapped[str] = mapped_column(Text, nullable=False)
    parts_used: Mapped[str | None] = mapped_column(Text, nullable=True)
    cost_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    downtime_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    next_due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="concluida", nullable=False)
    responsible_name: Mapped[str | None] = mapped_column(String(120), nullable=True)

    machine: Mapped["Machine"] = relationship(lazy="selectin")


class ProductionPlan(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "production_plans"

    plan_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    machine_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("machines.id", ondelete="SET NULL"),
        nullable=True,
    )
    planned_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class ProductionBatch(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Lote de produção própria com entrada automática em estoque e baixa de insumos."""

    __tablename__ = "production_batches"

    batch_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    machine_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("machines.id", ondelete="SET NULL"),
        nullable=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    finished_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    produced_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    approved_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    lost_quantity: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    unit_estimated_cost: Mapped[Decimal] = mapped_column(
        Numeric(14, 4), default=Decimal("0.0000"), nullable=False
    )
    responsible_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("employees.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_stock_posted: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    machine: Mapped["Machine | None"] = relationship(lazy="selectin")
    product = relationship("Product", lazy="selectin")
    consumptions: Mapped[list["ProductionConsumption"]] = relationship(
        back_populates="batch",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class ProductionConsumption(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "production_consumptions"

    batch_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("production_batches.id", ondelete="CASCADE"),
        nullable=False,
    )
    supply_product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(
        Numeric(14, 4), default=Decimal("0.0000"), nullable=False
    )

    batch: Mapped["ProductionBatch"] = relationship(back_populates="consumptions")
