import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class CompanySettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    company_name: str
    trade_name: str | None = None
    document_number: str | None = None
    timezone: str
    stock_deduction_trigger: Literal["on_dispatch", "on_confirmation"]
    auto_reserve_on_confirmation: bool
    allow_negative_stock_with_override: bool
    default_costing_method: str
    notes: str | None = None
    extra_settings: dict[str, Any] = {}
    updated_at: datetime


class CompanySettingsUpdateIn(BaseModel):
    company_name: str | None = Field(default=None, min_length=2, max_length=160)
    trade_name: str | None = Field(default=None, max_length=160)
    document_number: str | None = Field(default=None, max_length=32)
    timezone: str | None = Field(default=None, max_length=64)
    stock_deduction_trigger: Literal["on_dispatch", "on_confirmation"] | None = None
    auto_reserve_on_confirmation: bool | None = None
    allow_negative_stock_with_override: bool | None = None
    default_costing_method: Literal["weighted_average", "fifo"] | None = None
    notes: str | None = None
