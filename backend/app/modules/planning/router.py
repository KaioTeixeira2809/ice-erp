import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules.catalog.models import Product
from app.modules.crm.models import Customer
from app.modules.finance.models import AccountPayable, AccountReceivable
from app.modules.iam.deps import require_permissions
from app.modules.iam.models import User
from app.modules.inventory.models import InventoryBalance
from app.modules.logistics.models import Delivery
from app.modules.planning.models import Notification, OperationalTask
from app.modules.production.models import Machine, ProductionBatch
from app.modules.sales.models import Order

planning_router = APIRouter(
    prefix="/operations", tags=["Planejamento, Alertas e Inteligência Gerencial"]
)


class TaskIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    category: str = "producao"
    due_date: date | None = None
    priority: str = "media"
    notes: str | None = None


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    category: str
    due_date: date
    priority: str
    status: str
    source: str
    notes: str | None = None


class PlanningSuggestionOut(BaseModel):
    kind: str  # producao | compra | entrega | manutencao
    title: str
    rationale: str
    priority: str


class InsightOut(BaseModel):
    id: str
    identified: str
    trigger_indicator: str
    supporting_data: str
    potential_impact: str
    recommended_action: str
    priority: str  # alta | media | baixa


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    message: str
    category: str
    priority: str
    is_resolved: bool
    created_at: datetime


@planning_router.get(
    "/tasks",
    response_model=list[TaskOut],
    dependencies=[Depends(require_permissions("intelligence:read"))],
)
def list_tasks(db: Session = Depends(get_db)) -> list[OperationalTask]:
    return list(db.scalars(select(OperationalTask).order_by(OperationalTask.due_date.asc())).all())


@planning_router.post("/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("production:manage")),
) -> OperationalTask:
    task = OperationalTask(
        **payload.model_dump(exclude={"due_date"}),
        due_date=payload.due_date or date.today(),
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@planning_router.patch("/tasks/{task_id}/status", response_model=TaskOut)
def update_task_status(
    task_id: uuid.UUID,
    status_value: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("production:manage")),
) -> OperationalTask:
    task = db.scalar(select(OperationalTask).where(OperationalTask.id == task_id))
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tarefa não encontrada.")
    task.status = status_value
    db.commit()
    db.refresh(task)
    return task


@planning_router.get(
    "/planning-suggestions",
    response_model=list[PlanningSuggestionOut],
    dependencies=[Depends(require_permissions("intelligence:read"))],
)
def get_planning_suggestions(db: Session = Depends(get_db)) -> list[PlanningSuggestionOut]:
    """Cruza pedidos abertos, estoque mínimo e capacidade cadastrada para sugerir ações."""
    suggestions: list[PlanningSuggestionOut] = []

    products = list(db.scalars(select(Product).where(Product.is_active.is_(True))).all())
    balances = list(db.scalars(select(InventoryBalance)).all())
    pending_orders = list(
        db.scalars(
            select(Order).where(
                Order.status.in_(
                    ["recebido", "aguardando_confirmacao", "confirmado", "em_preparacao"]
                )
            )
        ).all()
    )

    demand_by_prod: dict[uuid.UUID, Decimal] = {}
    for o in pending_orders:
        for it in o.items:
            demand_by_prod[it.product_id] = (
                demand_by_prod.get(it.product_id, Decimal("0")) + it.quantity
            )

    for p in products:
        on_hand = sum(
            (b.quantity_on_hand for b in balances if b.product_id == p.id),
            Decimal("0.000"),
        )
        demand = demand_by_prod.get(p.id, Decimal("0.000"))
        if p.item_type == "finished_ice" and (on_hand < p.min_stock or on_hand < demand):
            needed = max(p.min_stock - on_hand, demand - on_hand, Decimal("0.000"))
            suggestions.append(
                PlanningSuggestionOut(
                    kind="producao",
                    title=f"Programar produção/reposição de {p.name}",
                    rationale=(
                        f"Saldo físico atual: {on_hand} {p.unit}. Pedidos pendentes: {demand}. "
                        f"Estoque mínimo: {p.min_stock}. Déficit estimado: {needed} {p.unit}."
                    ),
                    priority="alta" if on_hand < demand else "media",
                )
            )
        elif p.item_type in ("packaging", "supply") and on_hand < p.min_stock:
            suggestions.append(
                PlanningSuggestionOut(
                    kind="compra",
                    title=f"Solicitar compra de {p.name}",
                    rationale=(
                        f"Estoque atual ({on_hand} {p.unit}) abaixo do mínimo ({p.min_stock}). "
                        "Considerar prazo de entrega do fornecedor."
                    ),
                    priority="media",
                )
            )

    pending_deliveries = (
        db.scalar(
            select(func.count())
            .select_from(Delivery)
            .where(Delivery.status.in_(["pendente", "em_preparacao", "pronto"]))
        )
        or 0
    )
    if pending_deliveries > 0:
        suggestions.append(
            PlanningSuggestionOut(
                kind="entrega",
                title=f"Organizar expedição de {pending_deliveries} entrega(s) em aberto",
                rationale="Agrupar entregas por bairro/região para reduzir custo de deslocamento.",
                priority="media",
            )
        )

    return suggestions


@planning_router.get(
    "/intelligence-insights",
    response_model=list[InsightOut],
    dependencies=[Depends(require_permissions("intelligence:read"))],
)
def get_intelligence_insights(db: Session = Depends(get_db)) -> list[InsightOut]:
    """Motor de Diagnóstico Gerencial explicável com os 6 atributos obrigatórios."""
    insights: list[InsightOut] = []
    today = date.today()

    # 1. Margem comparativa 5kg vs 10kg e origem própria vs terceiros
    orders = list(db.scalars(select(Order).where(Order.status != "cancelado")).all())
    by_sku: dict[str, list[Decimal]] = {}
    rev_qty = Decimal("0")
    own_qty = Decimal("0")
    for o in orders:
        for it in o.items:
            rev_or_own = it.origin_type
            if rev_or_own == "third_party":
                rev_qty += it.quantity
            else:
                own_qty += it.quantity
            margin_val = it.subtotal - (it.quantity * it.unit_cost_snapshot)
            pct = (margin_val / it.subtotal * 100) if it.subtotal > 0 else Decimal("0")
            by_sku.setdefault(it.product.sku, []).append(pct)

    if "GELO-5KG" in by_sku and "GELO-10KG" in by_sku:
        m5 = sum(by_sku["GELO-5KG"]) / len(by_sku["GELO-5KG"])
        m10 = sum(by_sku["GELO-10KG"]) / len(by_sku["GELO-10KG"])
        if m10 + Decimal("5") < m5:
            insights.append(
                InsightOut(
                    id="margin-10kg-vs-5kg",
                    identified="Saco de 10 kg apresenta margem percentual inferior ao de 5 kg.",
                    trigger_indicator="Margem de Contribuição por Produto",
                    supporting_data=f"Margem média 5 kg: {m5:.1f}% vs 10 kg: {m10:.1f}%.",
                    potential_impact="Redução da rentabilidade global caso mix concentre em 10 kg.",
                    recommended_action=(
                        "Revisar tabela de preço do 10 kg no simulador ou custos de entrega."
                    ),
                    priority="media",
                )
            )

    # 2. Máquinas sem capacidade cadastrada ou paradas
    machines = list(db.scalars(select(Machine)).all())
    if not machines:
        insights.append(
            InsightOut(
                id="no-machines-configured",
                identified="Capacidade produtiva real ainda não foi cadastrada.",
                trigger_indicator="Cadastro de Máquinas e Parâmetros",
                supporting_data="0 máquinas cadastradas no módulo de Produção.",
                potential_impact="Impede comparar produção realizada contra potencial instalada.",
                recommended_action=(
                    "Cadastrar as máquinas disponíveis com capacidade diária real e ciclo."
                ),
                priority="alta",
            )
        )
    else:
        stopped = [m.name for m in machines if m.operational_status in ("parada", "manutencao")]
        if stopped:
            insights.append(
                InsightOut(
                    id="machines-stopped",
                    identified=f"Equipamento(s) fora de operação: {', '.join(stopped)}.",
                    trigger_indicator="Disponibilidade de Equipamentos",
                    supporting_data=(
                        f"{len(stopped)} de {len(machines)} máquina(s) indisponível(is)."
                    ),
                    potential_impact=(
                        "Risco de gargalo e aumento na compra emergencial de terceiros."
                    ),
                    recommended_action=(
                        "Priorizar manutenção corretiva e acompanhar compras de cobertura."
                    ),
                    priority="alta",
                )
            )

    # 3. Compras de terceiros crescendo enquanto produção própria está baixa
    if rev_qty > own_qty and (rev_qty + own_qty) > 0:
        insights.append(
            InsightOut(
                id="high-third-party-mix",
                identified="Volume vendido de gelo de terceiros supera a produção própria.",
                trigger_indicator="Mix Produção Própria vs Revenda",
                supporting_data=f"Revenda: {rev_qty} un vs Produção Própria: {own_qty} un.",
                potential_impact=(
                    "Compressão de margem caso custo de aquisição supere o de fabricação."
                ),
                recommended_action=(
                    "Avaliar capacidade das máquinas antes de comprar de terceiros."
                ),
                priority="media",
            )
        )

    # 4. Inadimplência / Contas vencidas
    overdue_recs = [
        r
        for r in db.scalars(
            select(AccountReceivable).where(AccountReceivable.status.in_(["aberta", "parcial"]))
        ).all()
        if r.due_date < today
    ]
    if overdue_recs:
        total_over = sum((r.original_amount - r.paid_amount for r in overdue_recs), Decimal("0.00"))
        insights.append(
            InsightOut(
                id="overdue-receivables",
                identified=f"Existem {len(overdue_recs)} título(s) a receber vencido(s).",
                trigger_indicator="Inadimplência / Contas a Receber",
                supporting_data=f"Total vencido em aberto: R$ {total_over}.",
                potential_impact="Pressão no fluxo de caixa e atraso na recuperação do CAPEX.",
                recommended_action="Acionar cobrança via WhatsApp no módulo Financeiro/CRM.",
                priority="alta",
            )
        )

    # 5. Perdas acumuladas
    batches = list(db.scalars(select(ProductionBatch)).all())
    produced = sum((b.produced_quantity for b in batches), Decimal("0"))
    lost = sum((b.lost_quantity for b in batches), Decimal("0"))
    if produced > 0 and (lost / produced * 100) > Decimal("3.0"):
        pct = (lost / produced * 100).quantize(Decimal("0.1"))
        insights.append(
            InsightOut(
                id="high-production-loss",
                identified=f"Taxa de perda produtiva em {pct}%.",
                trigger_indicator="Qualidade e Perdas de Produção",
                supporting_data=f"{lost} perdidos em {produced} produzidos.",
                potential_impact="Aumento direto do custo unitário por saco aprovado.",
                recommended_action="Investigar causas no módulo de Qualidade/Ocorrências.",
                priority="alta",
            )
        )

    # 6. Contas a pagar próximas/vencidas
    overdue_pays = [
        p
        for p in db.scalars(
            select(AccountPayable).where(AccountPayable.status.in_(["aberta", "parcial"]))
        ).all()
        if p.due_date <= today
    ]
    if overdue_pays:
        total_p = sum((p.original_amount - p.paid_amount for p in overdue_pays), Decimal("0.00"))
        insights.append(
            InsightOut(
                id="due-payables",
                identified=f"{len(overdue_pays)} conta(s) a pagar vencendo hoje ou em atraso.",
                trigger_indicator="Compromissos Financeiros",
                supporting_data=f"Soma em aberto: R$ {total_p}.",
                potential_impact="Risco de juros e bloqueio de fornecedores.",
                recommended_action=(
                    "Programar liquidação no painel Financeiro conforme saldo em conta."
                ),
                priority="alta",
            )
        )

    # 7. Clientes recorrentes sem compra recente (>= 21 dias)
    customers = list(db.scalars(select(Customer).where(Customer.is_active.is_(True))).all())
    now = datetime.now(UTC)
    churn_names: list[str] = []
    for c in customers:
        c_orders = [o for o in orders if o.customer_id == c.id]
        if len(c_orders) >= 2:
            last_dt = max(o.created_at for o in c_orders)
            dt_aware = last_dt if last_dt.tzinfo else last_dt.replace(tzinfo=UTC)
            if (now - dt_aware).days >= 21:
                churn_names.append(c.name)
    if churn_names:
        insights.append(
            InsightOut(
                id="recurring-customers-silent",
                identified=f"{len(churn_names)} cliente(s) recorrente(s) sem pedido há +21 dias.",
                trigger_indicator="Recorrência CRM",
                supporting_data=f"Clientes: {', '.join(churn_names[:5])}.",
                potential_impact="Perda silenciosa de receita recorrente.",
                recommended_action="Enviar mensagem de recompra via CRM.",
                priority="media",
            )
        )

    return insights


@planning_router.get(
    "/notifications",
    response_model=list[NotificationOut],
    dependencies=[Depends(require_permissions("intelligence:read"))],
)
def list_notifications(
    include_resolved: bool = False,
    db: Session = Depends(get_db),
) -> list[Notification]:
    stmt = select(Notification)
    if not include_resolved:
        stmt = stmt.where(Notification.is_resolved.is_(False))
    return list(db.scalars(stmt.order_by(Notification.created_at.desc()).limit(50)).all())


@planning_router.post("/notifications/{notif_id}/resolve", response_model=NotificationOut)
def resolve_notification(
    notif_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("intelligence:read")),
) -> Notification:
    notif = db.scalar(select(Notification).where(Notification.id == notif_id))
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notificação não encontrada."
        )
    notif.is_resolved = True
    notif.resolved_at = datetime.now(UTC)
    db.commit()
    db.refresh(notif)
    return notif


class AssistantQuestionIn(BaseModel):
    question: str = Field(min_length=2, max_length=300)


class AssistantAnswerOut(BaseModel):
    answer: str
    facts: list[str]
    mode: str = "deterministic_read_only"


@planning_router.post(
    "/ask-assistant",
    response_model=AssistantAnswerOut,
    dependencies=[Depends(require_permissions("intelligence:read"))],
)
def ask_management_assistant(
    payload: AssistantQuestionIn, db: Session = Depends(get_db)
) -> AssistantAnswerOut:
    """Responde perguntas gerenciais usando exclusivamente dados reais (somente leitura)."""
    q = payload.question.lower().strip()
    orders = list(db.scalars(select(Order).where(Order.status != "cancelado")).all())
    total_rev = sum((o.total_amount for o in orders), Decimal("0.00"))
    total_cogs = sum(
        (
            (it.quantity * it.unit_cost_snapshot).quantize(Decimal("0.01"))
            for o in orders
            for it in o.items
        ),
        Decimal("0.00"),
    )
    batches = list(db.scalars(select(ProductionBatch)).all())
    lost_qty = sum((b.lost_quantity for b in batches), Decimal("0"))
    approved_qty = sum((b.approved_quantity for b in batches), Decimal("0"))

    if any(k in q for k in ("custo", "produzir", "revenda", "margem")):
        balances = list(db.scalars(select(InventoryBalance)).all())
        own_costs = [
            b.avg_unit_cost
            for b in balances
            if b.origin_type == "own_production" and b.avg_unit_cost > 0
        ]
        rev_costs = [
            b.avg_unit_cost
            for b in balances
            if b.origin_type == "third_party" and b.avg_unit_cost > 0
        ]
        own_str = f"R$ {own_costs[0]}" if own_costs else "sem lotes valorados"
        rev_str = f"R$ {rev_costs[0]}" if rev_costs else "sem compras de revenda"
        margin = total_rev - total_cogs
        return AssistantAnswerOut(
            answer=(
                f"Custo médio próprio apurado: {own_str}; custo revenda: {rev_str}. "
                f"Margem de contribuição acumulada: R$ {margin} (faturamento R$ {total_rev})."
            ),
            facts=[
                f"Faturamento válido: R$ {total_rev}",
                f"Custo dos produtos vendidos (snapshot): R$ {total_cogs}",
                f"Produção aprovada: {approved_qty} un | Perdas: {lost_qty} un",
            ],
        )

    if any(k in q for k in ("cliente", "comprar", "inadimpl", "vencid")):
        recs = list(
            db.scalars(
                select(AccountReceivable).where(AccountReceivable.status.in_(["aberta", "parcial"]))
            ).all()
        )
        today = date.today()
        overdue = sum(
            (r.original_amount - r.paid_amount for r in recs if r.due_date < today),
            Decimal("0.00"),
        )
        return AssistantAnswerOut(
            answer=(
                f"Existem {len(orders)} pedido(s) válido(s) no histórico e R$ {overdue} "
                "em títulos vencidos. Consulte oportunidades de recompra no módulo CRM."
            ),
            facts=[
                f"Total de títulos em aberto: {len(recs)}",
                f"Valor vencido: R$ {overdue}",
            ],
        )

    if any(k in q for k in ("produz", "estoque", "falta", "repor")):
        plan_sug = get_planning_suggestions(db)
        lines = [s.title for s in plan_sug[:3]] or ["Estoque equilibrado no momento."]
        return AssistantAnswerOut(
            answer=f"Situação atual de reposição: {'; '.join(lines)}",
            facts=[s.rationale for s in plan_sug[:3]]
            or [f"Produção total aprovada: {approved_qty} un"],
        )

    insights = get_intelligence_insights(db)
    summary_insights = [i.identified for i in insights[:3]] or [
        "Nenhum desvio crítico identificado."
    ]
    return AssistantAnswerOut(
        answer=(
            f"Resumo operacional: faturamento válido de R$ {total_rev} em {len(orders)} "
            f"pedido(s), com margem bruta estimada de R$ {total_rev - total_cogs}. "
            "Pontos de atenção: " + " | ".join(summary_insights)
        ),
        facts=[
            f"Vendas válidas: {len(orders)} pedidos (R$ {total_rev})",
            f"Produção aprovada: {approved_qty} un | Perdas: {lost_qty} un",
            *[f"[{i.priority.upper()}] {i.identified}" for i in insights[:3]],
        ],
    )
