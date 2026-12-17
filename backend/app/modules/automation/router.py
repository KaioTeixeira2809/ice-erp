import csv
import io
import re
import uuid
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from openpyxl import load_workbook
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.catalog.models import Product
from app.modules.crm.models import Customer
from app.modules.finance.models import FinancialAccount, FinancialTransaction
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User

automation_router = APIRouter(prefix="/automation", tags=["Importações, Conciliação e Automações"])


class ImportRowPreview(BaseModel):
    row_number: int
    data: dict[str, str]
    valid: bool
    error: str | None = None


class ImportPreviewOut(BaseModel):
    target: str
    total_rows: int
    valid_rows: int
    invalid_rows: int
    rows: list[ImportRowPreview]


class ImportCommitIn(BaseModel):
    target: str  # customers | products
    rows: list[dict[str, str]]


class BankStatementLineOut(BaseModel):
    line_no: int
    tx_date: str
    description: str
    amount: Decimal
    direction: str  # inflow | outflow
    matched_transaction_id: str | None = None
    matched_description: str | None = None
    status: str  # conciliado | pendente


class ReconcileCommitItemIn(BaseModel):
    account_id: uuid.UUID
    tx_date: date
    description: str
    amount: Decimal
    direction: str


def _parse_table_upload(file: UploadFile, content: bytes) -> list[dict[str, str]]:
    filename = (file.filename or "").lower()
    rows: list[dict[str, str]] = []

    if filename.endswith(".xlsx"):
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        ws = wb.active
        it = ws.iter_rows(values_only=True)
        raw_headers = next(it, None)
        if not raw_headers:
            return []
        headers = [str(h or "").strip().lower() for h in raw_headers]
        for vals in it:
            if not any(v is not None and str(v).strip() != "" for v in vals):
                continue
            rows.append(
                {
                    headers[i]: str(
                        vals[i] if i < len(vals) and vals[i] is not None else ""
                    ).strip()
                    for i in range(len(headers))
                    if headers[i]
                }
            )
        return rows

    text = content.decode("utf-8-sig", errors="replace")
    dialect_delim = ";" if text.count(";") >= text.count(",") else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=dialect_delim)
    for raw in reader:
        cleaned = {
            (k or "").strip().lower(): (v or "").strip()
            for k, v in raw.items()
            if k is not None and k.strip() != ""
        }
        if any(cleaned.values()):
            rows.append(cleaned)
    return rows


@automation_router.post(
    "/import/preview",
    response_model=ImportPreviewOut,
    dependencies=[Depends(require_permissions("settings:update"))],
)
async def preview_spreadsheet_import(
    target: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> ImportPreviewOut:
    """Lê CSV ou Excel e valida duplicidades/campos antes de gravar qualquer dado."""
    if target not in ("customers", "products"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Alvo inválido. Utilize 'customers' ou 'products'.",
        )

    content = await file.read()
    raw_rows = _parse_table_upload(file, content)
    existing_customers = {c.name.strip().lower() for c in db.scalars(select(Customer)).all()}
    existing_skus = {p.sku.strip().upper() for p in db.scalars(select(Product)).all()}

    seen_keys: set[str] = set()
    previews: list[ImportRowPreview] = []

    for idx, row in enumerate(raw_rows, start=2):
        err: str | None = None
        if target == "customers":
            name = row.get("nome") or row.get("name") or ""
            if len(name) < 2:
                err = "Coluna 'nome' obrigatória (mín. 2 caracteres)."
            elif name.lower() in existing_customers or name.lower() in seen_keys:
                err = f"Cliente '{name}' já cadastrado ou duplicado na planilha."
            else:
                seen_keys.add(name.lower())
        else:
            sku = (row.get("sku") or row.get("codigo") or "").upper()
            name = row.get("nome") or row.get("name") or ""
            price_str = (row.get("preco") or row.get("default_price") or "0").replace(",", ".")
            if len(sku) < 2 or len(name) < 2:
                err = "Colunas 'sku' e 'nome' são obrigatórias."
            elif sku in existing_skus or sku in seen_keys:
                err = f"SKU '{sku}' já existe ou está duplicado na planilha."
            else:
                try:
                    Decimal(price_str)
                    seen_keys.add(sku)
                except InvalidOperation:
                    err = f"Preço inválido: '{price_str}'."

        previews.append(ImportRowPreview(row_number=idx, data=row, valid=err is None, error=err))

    valid_cnt = sum(1 for r in previews if r.valid)
    return ImportPreviewOut(
        target=target,
        total_rows=len(previews),
        valid_rows=valid_cnt,
        invalid_rows=len(previews) - valid_cnt,
        rows=previews,
    )


@automation_router.post("/import/commit", status_code=status.HTTP_201_CREATED)
def commit_spreadsheet_import(
    payload: ImportCommitIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("settings:update")),
) -> dict[str, int]:
    """Grava apenas linhas previamente validadas evitando duplicidades."""
    created = 0
    if payload.target == "customers":
        existing = {c.name.strip().lower() for c in db.scalars(select(Customer)).all()}
        for row in payload.rows:
            name = (row.get("nome") or row.get("name") or "").strip()
            if len(name) < 2 or name.lower() in existing:
                continue
            db.add(
                Customer(
                    name=name,
                    customer_type=(
                        row.get("tipo") or row.get("customer_type") or "consumidor_final"
                    ),
                    whatsapp=row.get("whatsapp") or row.get("telefone") or None,
                    address=row.get("endereco") or row.get("address") or None,
                    neighborhood=row.get("bairro") or row.get("neighborhood") or None,
                    city=row.get("cidade") or row.get("city") or None,
                )
            )
            existing.add(name.lower())
            created += 1
    elif payload.target == "products":
        existing_skus = {p.sku.strip().upper() for p in db.scalars(select(Product)).all()}
        for row in payload.rows:
            sku = (row.get("sku") or row.get("codigo") or "").strip().upper()
            name = (row.get("nome") or row.get("name") or "").strip()
            if len(sku) < 2 or len(name) < 2 or sku in existing_skus:
                continue
            price = Decimal((row.get("preco") or row.get("default_price") or "0").replace(",", "."))
            weight = Decimal((row.get("peso_kg") or row.get("weight_kg") or "0").replace(",", "."))
            db.add(
                Product(
                    sku=sku,
                    name=name,
                    item_type=row.get("categoria") or "finished_ice",
                    weight_kg=weight,
                    default_price=price,
                )
            )
            existing_skus.add(sku)
            created += 1
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Alvo inválido.")

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="spreadsheet_import",
        entity_id=payload.target,
        action="import",
        new_values={"target": payload.target, "created_count": created},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"created": created}


@automation_router.post(
    "/reconciliation/parse",
    response_model=list[BankStatementLineOut],
    dependencies=[Depends(require_permissions("finance:read"))],
)
async def parse_bank_statement(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> list[BankStatementLineOut]:
    """Lê extrato OFX ou CSV bancário e concilia automaticamente com movimentações internas."""
    content = await file.read()
    text = content.decode("utf-8-sig", errors="replace")
    txs = list(db.scalars(select(FinancialTransaction)).all())

    parsed: list[tuple[str, str, Decimal]] = []
    if "<OFX>" in text.upper() or "<STMTTRN>" in text.upper():
        blocks = re.findall(r"<STMTTRN>(.*?)</STMTTRN>", text, flags=re.IGNORECASE | re.DOTALL)
        for blk in blocks:
            dt_m = re.search(r"<DTPOSTED>(\d{8})", blk, flags=re.IGNORECASE)
            amt_m = re.search(r"<TRNAMT>([-+]?\d+(?:[.,]\d+)?)", blk, flags=re.IGNORECASE)
            memo_m = re.search(r"<MEMO>([^\r\n<]+)", blk, flags=re.IGNORECASE)
            if dt_m and amt_m:
                raw_dt = dt_m.group(1)
                iso_dt = f"{raw_dt[0:4]}-{raw_dt[4:6]}-{raw_dt[6:8]}"
                amt = Decimal(amt_m.group(1).replace(",", "."))
                desc = memo_m.group(1).strip() if memo_m else "Lançamento OFX"
                parsed.append((iso_dt, desc, amt))
    else:
        for row in _parse_table_upload(file, content):
            dt_str = row.get("data") or row.get("date") or date.today().isoformat()
            desc = (
                row.get("descricao") or row.get("description") or row.get("historico") or "Extrato"
            )
            amt_raw = (row.get("valor") or row.get("amount") or "0").replace(",", ".")
            try:
                amt = Decimal(amt_raw)
            except InvalidOperation:
                continue
            if "/" in dt_str:
                parts = dt_str.split("/")
                if len(parts) == 3:
                    dt_str = f"{parts[2]}-{parts[1]}-{parts[0]}"
            parsed.append((dt_str, desc, amt))

    results: list[BankStatementLineOut] = []
    for idx, (dt_iso, desc, raw_amt) in enumerate(parsed, start=1):
        direction = "inflow" if raw_amt >= 0 else "outflow"
        abs_amt = abs(raw_amt).quantize(Decimal("0.01"))
        match = next(
            (
                t
                for t in txs
                if t.direction == direction
                and t.amount == abs_amt
                and abs((t.occurred_at.date() - date.fromisoformat(dt_iso)).days) <= 3
            ),
            None,
        )
        results.append(
            BankStatementLineOut(
                line_no=idx,
                tx_date=dt_iso,
                description=desc,
                amount=abs_amt,
                direction=direction,
                matched_transaction_id=str(match.id) if match else None,
                matched_description=match.description if match else None,
                status="conciliado" if match else "pendente",
            )
        )
    return results


@automation_router.post("/reconciliation/commit", status_code=status.HTTP_201_CREATED)
def commit_bank_reconciliation_entry(
    payload: ReconcileCommitItemIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("finance:manage")),
) -> dict[str, str]:
    """Lança movimentação faltante identificada na conciliação bancária."""
    acc = db.scalar(select(FinancialAccount).where(FinancialAccount.id == payload.account_id))
    if acc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conta não encontrada.")

    amt = abs(payload.amount).quantize(Decimal("0.01"))
    acc.current_balance = (
        acc.current_balance + amt if payload.direction == "inflow" else acc.current_balance - amt
    )
    tx = FinancialTransaction(
        account_id=acc.id,
        direction=payload.direction,
        amount=amt,
        occurred_at=datetime(
            payload.tx_date.year, payload.tx_date.month, payload.tx_date.day, tzinfo=UTC
        ),
        payment_method="transferencia",
        description=f"[Conciliado] {payload.description}",
        reference_type="bank_reconciliation",
        reference_id=str(uuid.uuid4()),
        created_by_user_id=actor.id,
    )
    db.add(tx)
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="bank_reconciliation",
        entity_id=acc.id,
        action="reconcile_entry",
        new_values={"amount": str(amt), "direction": payload.direction},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"status": "conciliado", "new_balance": str(acc.current_balance)}
