import uuid
from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.quality.models import Occurrence

quality_router = APIRouter(prefix="/quality", tags=["Qualidade, Perdas e Ocorrências"])


class OccurrenceIn(BaseModel):
    occurrence_type: str = "perda_producao"
    sector: str = "Produção"
    product_id: uuid.UUID | None = None
    affected_quantity: Decimal = Decimal("0.000")
    estimated_cost: Decimal = Decimal("0.00")
    description: str = Field(min_length=3)
    root_cause: str | None = None
    corrective_action: str | None = None


class OccurrenceUpdateIn(BaseModel):
    root_cause: str | None = None
    corrective_action: str | None = None
    status: str | None = None


class OccurrenceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    occurrence_type: str
    sector: str
    occurred_at: datetime
    product_id: uuid.UUID | None = None
    affected_quantity: Decimal
    estimated_cost: Decimal
    description: str
    root_cause: str | None = None
    corrective_action: str | None = None
    status: str


@quality_router.get(
    "/occurrences",
    response_model=list[OccurrenceOut],
    dependencies=[Depends(require_permissions("quality:read"))],
)
def list_occurrences(db: Session = Depends(get_db)) -> list[Occurrence]:
    return list(db.scalars(select(Occurrence).order_by(Occurrence.occurred_at.desc())).all())


@quality_router.post(
    "/occurrences", response_model=OccurrenceOut, status_code=status.HTTP_201_CREATED
)
def create_occurrence(
    payload: OccurrenceIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("quality:manage")),
) -> Occurrence:
    occ = Occurrence(**payload.model_dump(), responsible_user_id=actor.id)
    db.add(occ)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="occurrence",
        entity_id=occ.id,
        action="create",
        new_values={"type": occ.occurrence_type, "cost": str(occ.estimated_cost)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(occ)
    return occ


@quality_router.patch("/occurrences/{occ_id}", response_model=OccurrenceOut)
def update_occurrence(
    occ_id: uuid.UUID,
    payload: OccurrenceUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("quality:manage")),
) -> Occurrence:
    occ = db.scalar(select(Occurrence).where(Occurrence.id == occ_id))
    if occ is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Ocorrência não encontrada."
        )
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(occ, k, v)
    db.commit()
    db.refresh(occ)
    return occ
