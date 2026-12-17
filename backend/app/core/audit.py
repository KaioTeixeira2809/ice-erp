import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.database import Base, UUIDPrimaryKeyMixin
from app.core.types import JSONDict


class AuditLog(UUIDPrimaryKeyMixin, Base):
    """Trilha de auditoria imutável para alterações e ações críticas no sistema."""

    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_entity", "entity_type", "entity_id"),
        Index("ix_audit_logs_created_at", "created_at"),
    )

    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    entity_type: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(80), nullable=False)
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    old_values: Mapped[dict[str, Any] | None] = mapped_column(JSONDict, nullable=True)
    new_values: Mapped[dict[str, Any] | None] = mapped_column(JSONDict, nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )


class IdempotencyRecord(UUIDPrimaryKeyMixin, Base):
    """Registro para impedir execução duplicada de operações críticas (vendas, produção, baixas)."""

    __tablename__ = "idempotency_records"
    __table_args__ = (
        Index("uq_idempotency_scope", "idempotency_key", "endpoint", "user_id", unique=True),
    )

    idempotency_key: Mapped[str] = mapped_column(String(128), nullable=False)
    endpoint: Mapped[str] = mapped_column(String(160), nullable=False)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    request_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    response_status: Mapped[int] = mapped_column(Integer, nullable=False)
    response_body: Mapped[dict[str, Any]] = mapped_column(JSONDict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )


def record_audit_log(
    db: Session,
    *,
    actor_user_id: uuid.UUID | None,
    entity_type: str,
    entity_id: str | uuid.UUID,
    action: str,
    old_values: dict[str, Any] | None = None,
    new_values: dict[str, Any] | None = None,
    reason: str | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Adiciona um evento de auditoria na sessão transacional atual."""
    entry = AuditLog(
        actor_user_id=actor_user_id,
        entity_type=entity_type,
        entity_id=str(entity_id),
        action=action,
        old_values=old_values,
        new_values=new_values,
        reason=reason,
        ip_address=ip_address,
    )
    db.add(entry)
    return entry
