import hashlib
import json
import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import IdempotencyRecord


def compute_request_hash(payload: Any) -> str:
    """Calcula hash SHA-256 canônico do corpo da requisição para validar idempotência."""
    serialized = json.dumps(payload, sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def get_idempotent_response(
    db: Session,
    *,
    idempotency_key: str | None,
    endpoint: str,
    user_id: uuid.UUID | None,
    request_hash: str,
) -> IdempotencyRecord | None:
    """Verifica se uma operação idempotente já foi processada anteriormente."""
    if not idempotency_key:
        return None

    stmt = select(IdempotencyRecord).where(
        IdempotencyRecord.idempotency_key == idempotency_key,
        IdempotencyRecord.endpoint == endpoint,
        IdempotencyRecord.user_id == user_id,
    )
    existing = db.scalar(stmt)
    if existing is None:
        return None

    if existing.request_hash != request_hash:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Chave de idempotência já utilizada com parâmetros diferentes.",
        )
    return existing


def save_idempotent_response(
    db: Session,
    *,
    idempotency_key: str | None,
    endpoint: str,
    user_id: uuid.UUID | None,
    request_hash: str,
    response_status: int,
    response_body: dict[str, Any],
) -> None:
    """Persiste o resultado de uma operação idempotente na mesma transação."""
    if not idempotency_key:
        return

    db.add(
        IdempotencyRecord(
            idempotency_key=idempotency_key,
            endpoint=endpoint,
            user_id=user_id,
            request_hash=request_hash,
            response_status=response_status,
            response_body=response_body,
        )
    )
