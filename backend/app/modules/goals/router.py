import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.modules.crm.models import Customer
from app.modules.goals.models import Goal
from app.modules.iam.deps import get_client_ip, require_permissions
from app.modules.iam.models import User
from app.modules.logistics.models import Delivery
from app.modules.production.models import ProductionBatch
from app.modules.sales.models import Order

goals_router = APIRouter(prefix="/goals", tags=["Metas e Faróis de Desempenho"])


class GoalIn(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    metric_key: str
    target_value: Decimal = Field(gt=0)
    unit: str = "BRL"
    period_start: date
    period_end: date
    polarity: str = "higher_better"
    green_threshold_pct: Decimal = Decimal("95.00")
    yellow_threshold_pct: Decimal = Decimal("80.00")
    pace_mode: str = "linear_elapsed"
    source_mode: str = "manual"
    rationale: str | None = None


class GoalPanelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    metric_key: str
    target_value: Decimal
    unit: str
    period_start: date
    period_end: date
    polarity: str
    pace_mode: str
    source_mode: str
    rationale: str | None = None
    realized_value: Decimal
    expected_to_date: Decimal
    achievement_pct: Decimal
    traffic_light: str  # green | yellow | red | gray
    status_reason: str
    data_origin: str


class GoalSuggestionOut(BaseModel):
    metric_key: str
    title: str
    unit: str
    suggested_target: Decimal
    historical_avg: Decimal
    trend_desc: str
    analyzed_data: str
    rationale: str


def _compute_metric_value(
    db: Session, metric_key: str, start: date, end: date
) -> tuple[Decimal, str]:
    orders = [
        o
        for o in db.scalars(select(Order).where(Order.status != "cancelado")).all()
        if start <= o.created_at.date() <= end
    ]

    if metric_key == "revenue":
        val = sum((o.total_amount for o in orders), Decimal("0.00"))
        return val, "Vendas confirmadas no período"

    if metric_key == "bags_sold":
        val = sum(
            (it.quantity for o in orders for it in o.items),
            Decimal("0.000"),
        )
        return val.quantize(Decimal("0.01")), "Itens vendidos em pedidos válidos"

    if metric_key == "production_bags":
        batches = [
            b
            for b in db.scalars(select(ProductionBatch)).all()
            if start <= b.finished_at.date() <= end
        ]
        val = sum((b.approved_quantity for b in batches), Decimal("0.000"))
        return val.quantize(Decimal("0.01")), "Lotes de produção aprovados"

    if metric_key == "on_time_pct":
        deliveries = [
            d
            for d in db.scalars(select(Delivery).where(Delivery.status == "entregue")).all()
            if d.delivered_at and start <= d.delivered_at.date() <= end
        ]
        if not deliveries:
            return Decimal("0.00"), "Sem entregas concluídas no período"
        on_time = sum(1 for d in deliveries if d.is_on_time is not False)
        pct = (Decimal(on_time) / Decimal(len(deliveries)) * Decimal("100")).quantize(
            Decimal("0.01")
        )
        return pct, f"{on_time}/{len(deliveries)} entregas no prazo"

    if metric_key == "loss_pct":
        batches = [
            b
            for b in db.scalars(select(ProductionBatch)).all()
            if start <= b.finished_at.date() <= end
        ]
        prod_total = sum((b.produced_quantity for b in batches), Decimal("0.000"))
        lost_total = sum((b.lost_quantity for b in batches), Decimal("0.000"))
        if prod_total <= 0:
            return Decimal("0.00"), "Sem lotes produzidos no período"
        pct = (lost_total / prod_total * Decimal("100")).quantize(Decimal("0.01"))
        return pct, f"{lost_total} perdidos de {prod_total} produzidos"

    if metric_key == "new_customers":
        cnt = sum(
            1 for c in db.scalars(select(Customer)).all() if start <= c.created_at.date() <= end
        )
        return Decimal(cnt), "Novos clientes cadastrados no período"

    return Decimal("0.00"), "Indicador personalizado"


def _evaluate_goal(db: Session, goal: Goal) -> GoalPanelOut:
    realized, origin = _compute_metric_value(
        db, goal.metric_key, goal.period_start, goal.period_end
    )
    today = date.today()

    total_days = max(1, (goal.period_end - goal.period_start).days + 1)
    if today < goal.period_start:
        elapsed_days = 0
    elif today > goal.period_end:
        elapsed_days = total_days
    else:
        elapsed_days = (today - goal.period_start).days + 1

    if goal.pace_mode == "linear_elapsed" and goal.polarity == "higher_better" and goal.unit != "%":
        expected_to_date = (
            goal.target_value * Decimal(elapsed_days) / Decimal(total_days)
        ).quantize(Decimal("0.01"))
    else:
        expected_to_date = goal.target_value

    if elapsed_days == 0:
        light = "gray"
        reason = "Período da meta ainda não iniciado."
        pct = Decimal("0.00")
    elif goal.polarity == "lower_better":
        pct = (
            (realized / goal.target_value * Decimal("100")).quantize(Decimal("0.01"))
            if goal.target_value > 0
            else Decimal("0.00")
        )
        if realized == 0 and "Sem " in origin:
            light = "gray"
            reason = origin
        elif realized <= goal.target_value:
            light = "green"
            reason = f"Dentro do limite máximo ({realized} <= {goal.target_value})."
        elif realized <= goal.target_value * Decimal("1.50"):
            light = "yellow"
            reason = f"Atenção: acima do limite ideal ({realized} vs {goal.target_value})."
        else:
            light = "red"
            reason = f"Crítico: muito acima do teto ({realized} vs {goal.target_value})."
    else:
        if expected_to_date <= 0:
            light = "gray"
            pct = Decimal("0.00")
            reason = "Sem base esperada no momento."
        elif realized == 0 and "Sem " in origin:
            light = "gray"
            pct = Decimal("0.00")
            reason = origin
        else:
            pct = (realized / expected_to_date * Decimal("100")).quantize(Decimal("0.01"))
            if pct >= goal.green_threshold_pct:
                light = "green"
                reason = f"No ritmo esperado ({pct}% do proporcional até hoje)."
            elif pct >= goal.yellow_threshold_pct:
                light = "yellow"
                reason = f"Atenção ao ritmo ({pct}% do esperado até hoje)."
            else:
                light = "red"
                reason = f"Abaixo do ritmo esperado ({pct}% de {expected_to_date})."

    return GoalPanelOut(
        id=goal.id,
        title=goal.title,
        metric_key=goal.metric_key,
        target_value=goal.target_value,
        unit=goal.unit,
        period_start=goal.period_start,
        period_end=goal.period_end,
        polarity=goal.polarity,
        pace_mode=goal.pace_mode,
        source_mode=goal.source_mode,
        rationale=goal.rationale,
        realized_value=realized,
        expected_to_date=expected_to_date,
        achievement_pct=pct,
        traffic_light=light,
        status_reason=reason,
        data_origin=origin,
    )


@goals_router.get(
    "",
    response_model=list[GoalPanelOut],
    dependencies=[Depends(require_permissions("goals:read"))],
)
def list_goals(db: Session = Depends(get_db)) -> list[GoalPanelOut]:
    goals = list(db.scalars(select(Goal).order_by(Goal.period_end.desc())).all())
    return [_evaluate_goal(db, g) for g in goals]


@goals_router.post("", response_model=GoalPanelOut, status_code=status.HTTP_201_CREATED)
def create_goal(
    payload: GoalIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("goals:manage")),
) -> GoalPanelOut:
    if payload.period_end < payload.period_start:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Data final da meta deve ser maior ou igual à inicial.",
        )
    goal = Goal(**payload.model_dump(), responsible_user_id=actor.id)
    db.add(goal)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="goal",
        entity_id=goal.id,
        action="create",
        new_values={"title": goal.title, "target": str(goal.target_value)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(goal)
    return _evaluate_goal(db, goal)


@goals_router.get(
    "/suggestions",
    response_model=list[GoalSuggestionOut],
    dependencies=[Depends(require_permissions("goals:read"))],
)
def suggest_goals(db: Session = Depends(get_db)) -> list[GoalSuggestionOut]:
    """Gera sugestões explicáveis apenas quando há histórico suficiente (nunca inventa)."""
    orders = list(db.scalars(select(Order).where(Order.status != "cancelado")).all())
    if len(orders) < 3:
        return []

    total_rev = sum((o.total_amount for o in orders), Decimal("0.00"))
    total_bags = sum((it.quantity for o in orders for it in o.items), Decimal("0.000"))

    months_active = max(
        1,
        len({(o.created_at.year, o.created_at.month) for o in orders}),
    )
    avg_rev = (total_rev / months_active).quantize(Decimal("0.01"))
    avg_bags = (total_bags / months_active).quantize(Decimal("0.01"))

    return [
        GoalSuggestionOut(
            metric_key="revenue",
            title="Meta de Faturamento Mensal (+10%)",
            unit="BRL",
            suggested_target=(avg_rev * Decimal("1.10")).quantize(Decimal("0.01")),
            historical_avg=avg_rev,
            trend_desc=f"Média observada em {months_active} mês(es) com {len(orders)} vendas",
            analyzed_data=f"Total faturado válido: R$ {total_rev}",
            rationale=(
                f"Com base na média histórica de R$ {avg_rev}/mês, sugere-se crescimento "
                "sustentável de 10% para o próximo ciclo."
            ),
        ),
        GoalSuggestionOut(
            metric_key="bags_sold",
            title="Meta de Sacos Vendidos (+10%)",
            unit="sacos",
            suggested_target=(avg_bags * Decimal("1.10")).quantize(Decimal("0.01")),
            historical_avg=avg_bags,
            trend_desc=f"Volume histórico apurado em {months_active} mês(es)",
            analyzed_data=f"Total movimentado: {total_bags} unidades",
            rationale=(
                f"Média histórica de {avg_bags} unidades/mês. Ajuste conforme sazonalidade "
                "antes de aceitar."
            ),
        ),
    ]
