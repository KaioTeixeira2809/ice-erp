from datetime import date
from decimal import Decimal

from sqlalchemy import Date, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class CapexInvestment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Registro de investimentos CAPEX (máquinas, freezers, veículo, reformas)."""

    __tablename__ = "capex_investments"

    description: Mapped[str] = mapped_column(String(180), nullable=False)
    category: Mapped[str] = mapped_column(
        String(64), default="Maquinas e Equipamentos", nullable=False
    )
    acquired_at: Mapped[date] = mapped_column(Date, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    supplier_name: Mapped[str | None] = mapped_column(String(140), nullable=True)
    payment_method: Mapped[str] = mapped_column(String(48), default="a_vista", nullable=False)
    useful_life_months: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="ativo", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class CostAllocationConfig(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Critérios transparentes e editáveis para rateio de custos indiretos."""

    __tablename__ = "cost_allocation_configs"

    singleton_key: Mapped[str] = mapped_column(
        String(32), default="default", unique=True, nullable=False
    )
    indirect_allocation_method: Mapped[str] = mapped_column(
        String(32), default="volume_kg", nullable=False
    )  # volume_kg | revenue_pct | units
    include_depreciation_in_cost: Mapped[bool] = mapped_column(default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
