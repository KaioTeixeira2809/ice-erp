import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import Date, ForeignKey, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Goal(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Metas manuais ou sugeridas pelo sistema com farol proporcional configurável."""

    __tablename__ = "goals"

    title: Mapped[str] = mapped_column(String(160), nullable=False)
    metric_key: Mapped[str] = mapped_column(
        String(48), nullable=False, index=True
    )  # revenue | bags_sold | production_bags | on_time_pct | loss_pct | new_customers | margin_pct
    target_value: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    unit: Mapped[str] = mapped_column(String(24), default="BRL", nullable=False)
    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)
    polarity: Mapped[str] = mapped_column(
        String(24), default="higher_better", nullable=False
    )  # higher_better | lower_better
    green_threshold_pct: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("95.00"), nullable=False
    )
    yellow_threshold_pct: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("80.00"), nullable=False
    )
    pace_mode: Mapped[str] = mapped_column(
        String(24), default="linear_elapsed", nullable=False
    )  # linear_elapsed | absolute
    source_mode: Mapped[str] = mapped_column(
        String(32), default="manual", nullable=False
    )  # manual | suggested_accepted
    rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    responsible_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(String(24), default="ativa", nullable=False)
