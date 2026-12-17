import uuid
from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class PermissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    module: str
    description: str


class RoleSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    is_system: bool
    is_active: bool


class RoleOut(RoleSummaryOut):
    description: str | None = None
    permissions: list[PermissionOut] = []


class RoleCreateIn(BaseModel):
    slug: str = Field(min_length=2, max_length=64, pattern=r"^[a-z0-9_-]+$")
    name: str = Field(min_length=2, max_length=100)
    description: str | None = None
    permission_codes: list[str] = Field(default_factory=list)


class RoleUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = None
    is_active: bool | None = None
    permission_codes: list[str] | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: EmailStr
    phone: str | None = None
    scope: str
    is_active: bool
    is_superuser: bool
    last_login_at: datetime | None = None
    roles: list[RoleSummaryOut] = []


class AuthMeOut(UserOut):
    permissions: list[str]


class BootstrapAdminIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=140)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=32)
    company_name: str | None = Field(default=None, max_length=160)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponseOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: AuthMeOut


class UserCreateIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=140)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=32)
    role_ids: list[uuid.UUID] = Field(default_factory=list)
    is_active: bool = True
    create_employee: bool = True
    job_title: str = Field(default="Operacional", max_length=80)


class UserUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=140)
    phone: str | None = Field(default=None, max_length=32)
    is_active: bool | None = None
    role_ids: list[uuid.UUID] | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)


class EmployeeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID | None = None
    full_name: str
    phone: str | None = None
    email: str | None = None
    job_title: str
    hired_at: date | None = None
    is_active: bool
    notes: str | None = None


class EmployeeCreateIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=140)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    job_title: str = Field(min_length=2, max_length=80)
    hired_at: date | None = None
    user_id: uuid.UUID | None = None
    notes: str | None = None


class EmployeeUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=140)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    job_title: str | None = Field(default=None, min_length=2, max_length=80)
    hired_at: date | None = None
    is_active: bool | None = None
    notes: str | None = None


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    actor_user_id: uuid.UUID | None = None
    entity_type: str
    entity_id: str
    action: str
    old_values: dict[str, Any] | None = None
    new_values: dict[str, Any] | None = None
    reason: str | None = None
    ip_address: str | None = None
    created_at: datetime
