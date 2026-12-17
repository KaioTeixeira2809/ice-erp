import uuid
from datetime import UTC, date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class OperationalTask(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Planejamento operacional integrado (produção, compras, entregas e manutenção)."""

    __tablename__ = "operational_tasks"

    title: Mapped[str] = mapped_column(String(180), nullable=False)
    category: Mapped[str] = mapped_column(
        String(32), default="producao", nullable=False
    )  # producao | compra | entrega | manutencao | financeiro
    due_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    priority: Mapped[str] = mapped_column(
        String(16), default="media", nullable=False
    )  # alta | media | baixa
    status: Mapped[str] = mapped_column(
        String(24), default="pendente", nullable=False
    )  # pendente | em_andamento | concluida
    source: Mapped[str] = mapped_column(String(24), default="manual", nullable=False)
    assigned_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("employees.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class Notification(UUIDPrimaryKeyMixin, Base):
    """Centro de notificações e alertas operacionais/gerenciais."""

    __tablename__ = "notifications"

    title: Mapped[str] = mapped_column(String(160), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    priority: Mapped[str] = mapped_column(
        String(16), default="media", nullable=False
    )  # alta | media | baixa
    target_permission: Mapped[str | None] = mapped_column(String(80), nullable=True)
    reference_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    reference_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_resolved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
        index=True,
    )
