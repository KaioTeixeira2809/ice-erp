from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.settings.demo_seed import seed_demo_dataset
from app.modules.settings.models import CompanySettings
from app.modules.settings.schemas import CompanySettingsOut, CompanySettingsUpdateIn

settings_router = APIRouter(prefix="/settings", tags=["Configurações da Empresa"])


def _get_or_create_settings(db: Session) -> CompanySettings:
    settings = db.scalar(select(CompanySettings).where(CompanySettings.singleton_key == "default"))
    if settings is None:
        settings = CompanySettings(singleton_key="default")
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


@settings_router.get(
    "",
    response_model=CompanySettingsOut,
    dependencies=[Depends(require_permissions("settings:read"))],
)
def get_company_settings(db: Session = Depends(get_db)) -> CompanySettings:
    return _get_or_create_settings(db)


@settings_router.patch("", response_model=CompanySettingsOut)
def update_company_settings(
    payload: CompanySettingsUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("settings:update")),
) -> CompanySettings:
    company = _get_or_create_settings(db)
    fields = (
        "company_name",
        "trade_name",
        "document_number",
        "timezone",
        "stock_deduction_trigger",
        "auto_reserve_on_confirmation",
        "allow_negative_stock_with_override",
        "default_costing_method",
        "notes",
    )
    old_values = {f: getattr(company, f) for f in fields}

    for field in fields:
        value = getattr(payload, field)
        if value is not None:
            setattr(company, field, value.strip() if isinstance(value, str) else value)

    new_values = {f: getattr(company, f) for f in fields}
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="company_settings",
        entity_id=company.id,
        action="update",
        old_values=old_values,
        new_values=new_values,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(company)
    return company


@settings_router.post("/seed-demo")
def trigger_demo_seed(
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("settings:update")),
) -> dict[str, int | str]:
    """Popula dados fictícios realistas caso o banco ainda esteja sem movimentações."""
    return seed_demo_dataset(db, actor=actor)
