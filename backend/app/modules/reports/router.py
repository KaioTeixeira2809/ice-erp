import csv
import io
from datetime import UTC, date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules.catalog.models import Product
from app.modules.finance.models import (
    AccountPayable,
    AccountReceivable,
    FinancialAccount,
    FinancialTransaction,
)
from app.modules.iam.deps import require_permissions
from app.modules.inventory.models import InventoryBalance
from app.modules.investments.models import CapexInvestment
from app.modules.logistics.models import Delivery
from app.modules.production.models import Machine, ProductionBatch
from app.modules.purchasing.models import Purchase
from app.modules.sales.models import Order

reports_router = APIRouter(prefix="/reports", tags=["Dashboard, Drill-Down e Exportações"])


class DailyChartPoint(BaseModel):
    label: str
    sales_total: Decimal
    inflows: Decimal
    outflows: Decimal


class MixSlice(BaseModel):
    label: str
    value: Decimal


class DashboardOverviewOut(BaseModel):
    period_start: date
    period_end: date
    # Comerciais
    revenue_today: Decimal
    revenue_week: Decimal
    revenue_month: Decimal
    revenue_year: Decimal
    revenue_period: Decimal
    orders_count: int
    bags_sold: Decimal
    volume_kg_sold: Decimal
    avg_ticket: Decimal
    # Financeiros
    available_balance: Decimal
    total_received: Decimal
    total_to_receive: Decimal
    total_overdue_receivable: Decimal
    total_paid: Decimal
    total_to_pay: Decimal
    operating_result_est: Decimal
    contribution_margin: Decimal
    # Produção & Estoque
    produced_units_period: Decimal
    lost_units_period: Decimal
    own_stock_5kg: Decimal
    own_stock_10kg: Decimal
    third_party_stock_total: Decimal
    low_stock_products_count: int
    machines_count: int
    installed_daily_capacity_kg: Decimal
    # Logística
    deliveries_done: int
    deliveries_pending: int
    deliveries_on_time_pct: Decimal
    avg_prep_minutes: Decimal
    avg_transit_minutes: Decimal
    # Estratégico
    total_capex: Decimal
    capex_recovered_pct: Decimal
    # Gráficos
    weekly_series: list[DailyChartPoint]
    sales_by_product: list[MixSlice]
    sales_by_customer_type: list[MixSlice]
    expenses_by_category: list[MixSlice]


@reports_router.get(
    "/dashboard",
    response_model=DashboardOverviewOut,
    dependencies=[Depends(require_permissions("reports:read"))],
)
def get_dashboard_overview(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> DashboardOverviewOut:
    today = date.today()
    p_end = end_date or today
    p_start = start_date or today.replace(day=1)
    week_start = today - timedelta(days=today.weekday())
    month_start = today.replace(day=1)
    year_start = today.replace(month=1, day=1)

    valid_orders = list(db.scalars(select(Order).where(Order.status != "cancelado")).all())
    period_orders = [o for o in valid_orders if p_start <= o.created_at.date() <= p_end]

    rev_today = sum(
        (o.total_amount for o in valid_orders if o.created_at.date() == today), Decimal("0.00")
    )
    rev_week = sum(
        (o.total_amount for o in valid_orders if o.created_at.date() >= week_start), Decimal("0.00")
    )
    rev_month = sum(
        (o.total_amount for o in valid_orders if o.created_at.date() >= month_start),
        Decimal("0.00"),
    )
    rev_year = sum(
        (o.total_amount for o in valid_orders if o.created_at.date() >= year_start), Decimal("0.00")
    )
    rev_period = sum((o.total_amount for o in period_orders), Decimal("0.00"))

    bags_sold = sum((it.quantity for o in period_orders for it in o.items), Decimal("0.000"))
    kg_sold = sum(
        (it.quantity * it.product.weight_kg for o in period_orders for it in o.items if it.product),
        Decimal("0.000"),
    )
    cogs_period = sum(
        (
            (it.quantity * it.unit_cost_snapshot).quantize(Decimal("0.01"))
            for o in period_orders
            for it in o.items
        ),
        Decimal("0.00"),
    )
    avg_ticket = (
        (rev_period / len(period_orders)).quantize(Decimal("0.01"))
        if period_orders
        else Decimal("0.00")
    )

    accounts = list(
        db.scalars(select(FinancialAccount).where(FinancialAccount.is_active.is_(True))).all()
    )
    available_bal = sum((a.current_balance for a in accounts), Decimal("0.00"))

    txs = list(db.scalars(select(FinancialTransaction)).all())
    period_txs = [t for t in txs if p_start <= t.occurred_at.date() <= p_end]
    received_period = sum(
        (t.amount for t in period_txs if t.direction == "inflow"), Decimal("0.00")
    )
    paid_period = sum((t.amount for t in period_txs if t.direction == "outflow"), Decimal("0.00"))

    open_recs = list(
        db.scalars(
            select(AccountReceivable).where(AccountReceivable.status.in_(["aberta", "parcial"]))
        ).all()
    )
    to_receive = sum((r.original_amount - r.paid_amount for r in open_recs), Decimal("0.00"))
    overdue_rec = sum(
        (r.original_amount - r.paid_amount for r in open_recs if r.due_date < today),
        Decimal("0.00"),
    )

    open_pays = list(
        db.scalars(
            select(AccountPayable).where(AccountPayable.status.in_(["aberta", "parcial"]))
        ).all()
    )
    to_pay = sum((p.original_amount - p.paid_amount for p in open_pays), Decimal("0.00"))

    batches = [
        b
        for b in db.scalars(select(ProductionBatch)).all()
        if p_start <= b.finished_at.date() <= p_end
    ]
    prod_units = sum((b.approved_quantity for b in batches), Decimal("0.000"))
    lost_units = sum((b.lost_quantity for b in batches), Decimal("0.000"))

    balances = list(db.scalars(select(InventoryBalance)).all())
    products = list(db.scalars(select(Product).where(Product.is_active.is_(True))).all())

    stock_5kg = sum(
        (b.quantity_on_hand for b in balances if b.product and b.product.sku == "GELO-5KG"),
        Decimal("0.000"),
    )
    stock_10kg = sum(
        (b.quantity_on_hand for b in balances if b.product and b.product.sku == "GELO-10KG"),
        Decimal("0.000"),
    )
    third_party_total = sum(
        (b.quantity_on_hand for b in balances if b.origin_type == "third_party"),
        Decimal("0.000"),
    )
    low_stock_cnt = sum(
        1
        for p in products
        if p.min_stock > 0
        and sum((b.quantity_on_hand for b in balances if b.product_id == p.id), Decimal("0"))
        < p.min_stock
    )

    machines = list(db.scalars(select(Machine)).all())
    installed_cap = sum(
        (
            m.nominal_capacity_kg_day or Decimal("0.00")
            for m in machines
            if m.operational_status == "ativa"
        ),
        Decimal("0.00"),
    )

    deliveries = list(db.scalars(select(Delivery)).all())
    del_done = [
        d
        for d in deliveries
        if d.status == "entregue" and d.delivered_at and p_start <= d.delivered_at.date() <= p_end
    ]
    del_pending = [
        d for d in deliveries if d.status in ("pendente", "em_preparacao", "pronto", "saiu_entrega")
    ]
    on_time_cnt = sum(1 for d in del_done if d.is_on_time is not False)
    on_time_pct = (
        (Decimal(on_time_cnt) / Decimal(len(del_done)) * Decimal("100")).quantize(Decimal("0.01"))
        if del_done
        else Decimal("100.00")
    )

    prep_list = []
    transit_list = []
    for d in del_done:
        if d.dispatched_at:
            start_ref = d.prep_started_at or d.created_at
            s_aw = start_ref if start_ref.tzinfo else start_ref.replace(tzinfo=UTC)
            disp_aw = (
                d.dispatched_at if d.dispatched_at.tzinfo else d.dispatched_at.replace(tzinfo=UTC)
            )
            prep_list.append(max(0, (disp_aw - s_aw).total_seconds() / 60))
            if d.delivered_at:
                deliv_aw = (
                    d.delivered_at if d.delivered_at.tzinfo else d.delivered_at.replace(tzinfo=UTC)
                )
                transit_list.append(max(0, (deliv_aw - disp_aw).total_seconds() / 60))

    avg_prep = (
        Decimal(str(round(sum(prep_list) / len(prep_list), 1))) if prep_list else Decimal("0.0")
    )
    avg_transit = (
        Decimal(str(round(sum(transit_list) / len(transit_list), 1)))
        if transit_list
        else Decimal("0.0")
    )

    capex_total = sum(
        (
            c.amount
            for c in db.scalars(
                select(CapexInvestment).where(CapexInvestment.status == "ativo")
            ).all()
        ),
        Decimal("0.00"),
    )
    all_in = sum((t.amount for t in txs if t.direction == "inflow"), Decimal("0.00"))
    all_out = sum((t.amount for t in txs if t.direction == "outflow"), Decimal("0.00"))
    net_cash = max(Decimal("0.00"), all_in - all_out)
    capex_rec_pct = (
        min(Decimal("100.00"), (net_cash / capex_total * Decimal("100")).quantize(Decimal("0.01")))
        if capex_total > 0
        else Decimal("0.00")
    )

    # Série dos últimos 7 dias para gráfico de barras
    weekly_series: list[DailyChartPoint] = []
    for delta in range(6, -1, -1):
        d_day = today - timedelta(days=delta)
        s_day = sum(
            (o.total_amount for o in valid_orders if o.created_at.date() == d_day), Decimal("0.00")
        )
        in_day = sum(
            (t.amount for t in txs if t.direction == "inflow" and t.occurred_at.date() == d_day),
            Decimal("0.00"),
        )
        out_day = sum(
            (t.amount for t in txs if t.direction == "outflow" and t.occurred_at.date() == d_day),
            Decimal("0.00"),
        )
        weekly_series.append(
            DailyChartPoint(
                label=d_day.strftime("%d/%m"),
                sales_total=s_day,
                inflows=in_day,
                outflows=out_day,
            )
        )

    prod_map: dict[str, Decimal] = {}
    ctype_map: dict[str, Decimal] = {}
    for o in period_orders:
        ctype = o.customer.customer_type if o.customer else "outros"
        ctype_map[ctype] = ctype_map.get(ctype, Decimal("0.00")) + o.total_amount
        for it in o.items:
            p_name = it.product.name if it.product else "Produto"
            prod_map[p_name] = prod_map.get(p_name, Decimal("0.00")) + it.subtotal

    exp_map: dict[str, Decimal] = {}
    for t in period_txs:
        if t.direction == "outflow":
            cat_name = t.category.name if t.category else "Outras Saídas"
            exp_map[cat_name] = exp_map.get(cat_name, Decimal("0.00")) + t.amount

    return DashboardOverviewOut(
        period_start=p_start,
        period_end=p_end,
        revenue_today=rev_today,
        revenue_week=rev_week,
        revenue_month=rev_month,
        revenue_year=rev_year,
        revenue_period=rev_period,
        orders_count=len(period_orders),
        bags_sold=bags_sold,
        volume_kg_sold=kg_sold,
        avg_ticket=avg_ticket,
        available_balance=available_bal,
        total_received=received_period,
        total_to_receive=to_receive,
        total_overdue_receivable=overdue_rec,
        total_paid=paid_period,
        total_to_pay=to_pay,
        operating_result_est=received_period - paid_period,
        contribution_margin=rev_period - cogs_period,
        produced_units_period=prod_units,
        lost_units_period=lost_units,
        own_stock_5kg=stock_5kg,
        own_stock_10kg=stock_10kg,
        third_party_stock_total=third_party_total,
        low_stock_products_count=low_stock_cnt,
        machines_count=len(machines),
        installed_daily_capacity_kg=installed_cap,
        deliveries_done=len(del_done),
        deliveries_pending=len(del_pending),
        deliveries_on_time_pct=on_time_pct,
        avg_prep_minutes=avg_prep,
        avg_transit_minutes=avg_transit,
        total_capex=capex_total,
        capex_recovered_pct=capex_rec_pct,
        weekly_series=weekly_series,
        sales_by_product=[MixSlice(label=k, value=v) for k, v in prod_map.items()],
        sales_by_customer_type=[MixSlice(label=k, value=v) for k, v in ctype_map.items()],
        expenses_by_category=[MixSlice(label=k, value=v) for k, v in exp_map.items()],
    )


@reports_router.get(
    "/drilldown/{metric}",
    dependencies=[Depends(require_permissions("reports:read"))],
)
def get_metric_drilldown(metric: str, db: Session = Depends(get_db)) -> list[dict]:
    """Permite clicar em qualquer indicador do dashboard e ver os registros de origem."""
    if metric == "sales":
        rows = list(
            db.scalars(
                select(Order)
                .where(Order.status != "cancelado")
                .order_by(Order.order_number.desc())
                .limit(50)
            ).all()
        )
        return [
            {
                "Referência": f"Pedido #{o.order_number}",
                "Cliente": o.customer.name if o.customer else "-",
                "Tipo": o.sale_type,
                "Status": o.status,
                "Valor": float(o.total_amount),
                "Data": o.created_at.strftime("%d/%m/%Y %H:%M"),
            }
            for o in rows
        ]
    if metric == "receivables":
        rows = list(
            db.scalars(
                select(AccountReceivable).where(AccountReceivable.status.in_(["aberta", "parcial"]))
            ).all()
        )
        return [
            {
                "Descrição": r.description,
                "Cliente": r.customer.name if r.customer else "-",
                "Vencimento": r.due_date.strftime("%d/%m/%Y"),
                "Em aberto": float(r.original_amount - r.paid_amount),
                "Status": r.status,
            }
            for r in rows
        ]
    if metric == "payables":
        rows = list(
            db.scalars(
                select(AccountPayable).where(AccountPayable.status.in_(["aberta", "parcial"]))
            ).all()
        )
        return [
            {
                "Favorecido": p.beneficiary_name,
                "Descrição": p.description,
                "Vencimento": p.due_date.strftime("%d/%m/%Y"),
                "Em aberto": float(p.original_amount - p.paid_amount),
                "Status": p.status,
            }
            for p in rows
        ]
    if metric == "production":
        rows = list(
            db.scalars(
                select(ProductionBatch).order_by(ProductionBatch.finished_at.desc()).limit(50)
            ).all()
        )
        return [
            {
                "Lote": b.batch_code,
                "Produto": b.product.name if b.product else "-",
                "Aprovado": float(b.approved_quantity),
                "Perda": float(b.lost_quantity),
                "Data": b.finished_at.strftime("%d/%m/%Y %H:%M"),
            }
            for b in rows
        ]
    if metric == "deliveries":
        rows = list(
            db.scalars(select(Delivery).order_by(Delivery.created_at.desc()).limit(50)).all()
        )
        return [
            {
                "Pedido": f"#{d.order.order_number}" if d.order else "-",
                "Cliente": d.order.customer.name if d.order and d.order.customer else "-",
                "Região": d.region or "-",
                "Status": d.status,
            }
            for d in rows
        ]
    if metric == "purchases":
        rows = list(
            db.scalars(select(Purchase).order_by(Purchase.purchase_number.desc()).limit(50)).all()
        )
        return [
            {
                "Compra": f"#{p.purchase_number}",
                "Fornecedor": p.supplier.name if p.supplier else "-",
                "Status": p.status,
                "Total": float(p.total_amount),
                "Data": p.order_date.strftime("%d/%m/%Y"),
            }
            for p in rows
        ]
    return []


@reports_router.get(
    "/export/{dataset}",
    dependencies=[Depends(require_permissions("reports:read"))],
)
def export_dataset(
    dataset: str,
    fmt: str = Query(default="xlsx", pattern="^(xlsx|csv)$"),
    db: Session = Depends(get_db),
):
    """Exporta dados operacionais e financeiros reais em Excel (.xlsx) ou CSV."""
    rows = get_metric_drilldown(dataset, db)
    if not rows:
        rows = [{"Informação": "Nenhum registro disponível para exportação."}]
    headers = list(rows[0].keys())

    if fmt == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=headers, delimiter=";")
        writer.writeheader()
        writer.writerows(rows)
        return StreamingResponse(
            iter([buf.getvalue().encode("utf-8-sig")]),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=ice-erp-{dataset}.csv"},
        )

    wb = Workbook()
    ws = wb.active
    ws.title = dataset[:30]
    ws.append(headers)
    for row in rows:
        ws.append([row[h] for h in headers])

    out_stream = io.BytesIO()
    wb.save(out_stream)
    out_stream.seek(0)
    return StreamingResponse(
        out_stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=ice-erp-{dataset}.xlsx"},
    )


class AbcItemOut(BaseModel):
    label: str
    revenue: Decimal
    share_pct: Decimal
    cumulative_pct: Decimal
    abc_class: str  # A | B | C


class SeasonalityPointOut(BaseModel):
    month: str
    revenue: Decimal
    orders_count: int


class AdvancedAnalyticsOut(BaseModel):
    abc_customers: list[AbcItemOut]
    abc_products: list[AbcItemOut]
    top3_customer_concentration_pct: Decimal
    seasonality: list[SeasonalityPointOut]
    avg_receivable_days: Decimal
    avg_payable_days: Decimal
    financial_cycle_days: Decimal
    demand_forecast_next_30d_units: Decimal
    forecast_note: str


def _build_abc(totals: dict[str, Decimal]) -> list[AbcItemOut]:
    grand = sum(totals.values(), Decimal("0.00"))
    if grand <= 0:
        return []
    ordered = sorted(totals.items(), key=lambda kv: kv[1], reverse=True)
    cum = Decimal("0.00")
    out: list[AbcItemOut] = []
    for name, val in ordered:
        share = (val / grand * Decimal("100")).quantize(Decimal("0.01"))
        cum = min(Decimal("100.00"), cum + share)
        cls = (
            "A"
            if cum <= Decimal("80.00") or len(out) == 0
            else "B"
            if cum <= Decimal("95.00")
            else "C"
        )
        out.append(
            AbcItemOut(
                label=name,
                revenue=val,
                share_pct=share,
                cumulative_pct=cum,
                abc_class=cls,
            )
        )
    return out


@reports_router.get(
    "/advanced-analytics",
    response_model=AdvancedAnalyticsOut,
    dependencies=[Depends(require_permissions("reports:read"))],
)
def get_advanced_analytics(db: Session = Depends(get_db)) -> AdvancedAnalyticsOut:
    """Curva ABC de clientes/produtos, sazonalidade, ciclo financeiro e previsão de demanda."""
    orders = list(db.scalars(select(Order).where(Order.status != "cancelado")).all())

    cust_totals: dict[str, Decimal] = {}
    prod_totals: dict[str, Decimal] = {}
    month_map: dict[str, tuple[Decimal, int]] = {}
    total_units = Decimal("0.000")

    for o in orders:
        c_name = o.customer.name if o.customer else "Cliente"
        cust_totals[c_name] = cust_totals.get(c_name, Decimal("0.00")) + o.total_amount
        m_key = o.created_at.strftime("%Y-%m")
        prev_rev, prev_cnt = month_map.get(m_key, (Decimal("0.00"), 0))
        month_map[m_key] = (prev_rev + o.total_amount, prev_cnt + 1)

        for it in o.items:
            p_name = it.product.name if it.product else "Produto"
            prod_totals[p_name] = prod_totals.get(p_name, Decimal("0.00")) + it.subtotal
            total_units += it.quantity

    abc_cust = _build_abc(cust_totals)
    abc_prod = _build_abc(prod_totals)
    top3_pct = sum((c.share_pct for c in abc_cust[:3]), Decimal("0.00"))

    seasonality = [
        SeasonalityPointOut(month=k, revenue=v[0], orders_count=v[1])
        for k, v in sorted(month_map.items())
    ]

    recs = list(
        db.scalars(select(AccountReceivable).where(AccountReceivable.status != "cancelada")).all()
    )
    pays = list(
        db.scalars(select(AccountPayable).where(AccountPayable.status != "cancelada")).all()
    )
    rec_days = [max(0, (r.due_date - r.issue_date).days) for r in recs]
    pay_days = [max(0, (p.due_date - p.issue_date).days) for p in pays]
    avg_rec = Decimal(str(round(sum(rec_days) / len(rec_days), 1))) if rec_days else Decimal("0.0")
    avg_pay = Decimal(str(round(sum(pay_days) / len(pay_days), 1))) if pay_days else Decimal("0.0")

    months_count = max(1, len(month_map))
    forecast_30d = (
        (total_units / months_count).quantize(Decimal("0.1")) if orders else Decimal("0.0")
    )
    note = (
        f"Projeção baseada na média histórica de {len(orders)} pedido(s) em {months_count} mês(es)."
        if orders
        else "Sem histórico suficiente de vendas para projeção de demanda."
    )

    return AdvancedAnalyticsOut(
        abc_customers=abc_cust,
        abc_products=abc_prod,
        top3_customer_concentration_pct=top3_pct,
        seasonality=seasonality,
        avg_receivable_days=avg_rec,
        avg_payable_days=avg_pay,
        financial_cycle_days=avg_rec - avg_pay,
        demand_forecast_next_30d_units=forecast_30d,
        forecast_note=note,
    )
