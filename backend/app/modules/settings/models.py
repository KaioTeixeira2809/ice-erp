from typing import Any

from sqlalchemy import Boolean, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.core.types import JSONDict


class CompanySettings(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Parâmetros operacionais e financeiros globais configuráveis pela empresa."""

    __tablename__ = "company_settings"

    singleton_key: Mapped[str] = mapped_column(
        String(32),
        default="default",
        unique=True,
        nullable=False,
    )
    company_name: Mapped[str] = mapped_column(
        String(160), default="Empresa de Gelo", nullable=False
    )
    trade_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    document_number: Mapped[str | None] = mapped_column(String(32), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="America/Sao_Paulo", nullable=False)

    # Regras operacionais configuráveis (decisões validadas na Fase 0)
    # on_dispatch: reserva na confirmação do pedido e baixa física na saída/retirada
    # on_confirmation: baixa física imediata na confirmação do pedido
    stock_deduction_trigger: Mapped[str] = mapped_column(
        String(32),
        default="on_dispatch",
        nullable=False,
    )
    auto_reserve_on_confirmation: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    allow_negative_stock_with_override: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    default_costing_method: Mapped[str] = mapped_column(
        String(32),
        default="weighted_average",
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    extra_settings: Mapped[dict[str, Any]] = mapped_column(JSONDict, default=dict, nullable=False)
