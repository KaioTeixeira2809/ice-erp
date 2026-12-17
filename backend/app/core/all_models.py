"""Importa todos os modelos SQLAlchemy para descoberta automática pelo Alembic."""

from app.core.audit import AuditLog, IdempotencyRecord  # noqa: F401
from app.modules.iam.models import (  # noqa: F401
    Employee,
    Permission,
    RefreshToken,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.modules.settings.models import CompanySettings  # noqa: F401
