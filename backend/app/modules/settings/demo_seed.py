from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.modules.catalog.models import CustomerCustomPrice, Product
from app.modules.crm.models import Customer
from app.modules.finance.models import (
    AccountPayable,
    AccountReceivable,
    ExpenseCategory,
    FinancialAccount,
    FinancialTransaction,
)
from app.modules.goals.models import Goal
from app.modules.iam.models import Employee, User
from app.modules.inventory.service import apply_stock_movement
from app.modules.investments.models import CapexInvestment
from app.modules.logistics.models import Delivery, Vehicle, VehicleExpenseLog
from app.modules.planning.models import OperationalTask
from app.modules.production.models import Machine, MachineMaintenance, ProductionBatch
from app.modules.purchasing.models import Purchase, PurchaseItem, Supplier
from app.modules.quality.models import Occurrence
from app.modules.sales.models import Order, OrderItem
from app.modules.settings.seed import seed_operational_defaults


def seed_demo_dataset(db: Session, actor: User | None = None) -> dict[str, int | str]:
    """Popula dados fictícios realistas de forma idempotente para testar todos os módulos."""
    seed_operational_defaults(db)

    existing_orders = db.scalar(select(func.count()).select_from(Order)) or 0
    if existing_orders > 0:
        return {"status": "already_populated", "orders_created": 0}

    today = date.today()
    now = datetime.now(UTC)

    # 1. Colaboradores operacionais
    emp_driver = db.scalar(select(Employee).where(Employee.full_name == "Marcos Entregador"))
    if emp_driver is None:
        emp_driver = Employee(
            full_name="Marcos Entregador",
            phone="(11) 99123-4567",
            job_title="Motorista / Entregador",
            hired_at=today - timedelta(days=90),
        )
        db.add(emp_driver)
    emp_prod = db.scalar(select(Employee).where(Employee.full_name == "Lucas Produção"))
    if emp_prod is None:
        emp_prod = Employee(
            full_name="Lucas Produção",
            phone="(11) 99234-5678",
            job_title="Operador de Produção",
            hired_at=today - timedelta(days=90),
        )
        db.add(emp_prod)
    db.flush()

    # 2. Produtos base
    p5 = db.scalar(select(Product).where(Product.sku == "GELO-5KG"))
    p10 = db.scalar(select(Product).where(Product.sku == "GELO-10KG"))
    emb5 = db.scalar(select(Product).where(Product.sku == "EMB-5KG"))
    emb10 = db.scalar(select(Product).where(Product.sku == "EMB-10KG"))
    assert p5 and p10 and emb5 and emb10

    # Entrada inicial de embalagens
    apply_stock_movement(
        db,
        product=emb5,
        origin_type="supply",
        movement_type="purchase_in",
        quantity_delta=Decimal("800.000"),
        unit_cost=Decimal("0.3500"),
        reference_type="demo_seed",
        reference_id="init-emb5",
        actor=actor,
        notes="Estoque inicial de embalagens 5kg (Demo)",
    )
    apply_stock_movement(
        db,
        product=emb10,
        origin_type="supply",
        movement_type="purchase_in",
        quantity_delta=Decimal("500.000"),
        unit_cost=Decimal("0.5500"),
        reference_type="demo_seed",
        reference_id="init-emb10",
        actor=actor,
        notes="Estoque inicial de embalagens 10kg (Demo)",
    )

    # 3. Máquinas + Manutenção + Lotes de Produção Própria
    m1 = Machine(
        name="Fabricadora Everest EGC-1500",
        machine_type="Fabricadora de Gelo em Cubo",
        manufacturer="Everest",
        model="EGC-1500",
        nominal_capacity_kg_day=Decimal("1500.00"),
        cycle_minutes=22,
        power_kw=Decimal("4.200"),
        acquired_at=today - timedelta(days=60),
        investment_value=Decimal("22000.00"),
        operational_status="ativa",
        operating_hours_desc="06:00 às 20:00",
        location="Área Produção Principal",
    )
    m2 = Machine(
        name="Câmara Fria Modular 4T",
        machine_type="Armazenamento Refrigerado",
        manufacturer="Frigostrella",
        model="CF-4000",
        nominal_capacity_kg_day=Decimal("4000.00"),
        acquired_at=today - timedelta(days=60),
        investment_value=Decimal("8000.00"),
        operational_status="ativa",
        location="Galpão Central",
    )
    db.add_all([m1, m2])
    db.flush()

    db.add(
        MachineMaintenance(
            machine_id=m1.id,
            maintenance_type="preventiva",
            description="Limpeza de condensador e troca de filtro de água",
            parts_used="Filtro carvão ativado",
            cost_amount=Decimal("280.00"),
            downtime_minutes=45,
            occurred_at=now - timedelta(days=12),
            completed_at=now - timedelta(days=12),
            next_due_date=today + timedelta(days=18),
            status="concluida",
            responsible_name="Lucas Produção",
        )
    )

    # Lotes produzidos
    for idx, (prod, prod_qty, app_qty, lost_qty, cost, days_ago) in enumerate(
        [
            (p5, Decimal("185"), Decimal("180"), Decimal("5"), Decimal("2.4000"), 4),
            (p10, Decimal("123"), Decimal("120"), Decimal("3"), Decimal("4.2000"), 2),
            (p5, Decimal("140"), Decimal("140"), Decimal("0"), Decimal("2.3500"), 0),
        ],
        start=1,
    ):
        batch = ProductionBatch(
            batch_code=f"LOTE-DEMO-0{idx}",
            machine_id=m1.id,
            product_id=prod.id,
            started_at=now - timedelta(days=days_ago, hours=4),
            finished_at=now - timedelta(days=days_ago),
            produced_quantity=prod_qty,
            approved_quantity=app_qty,
            lost_quantity=lost_qty,
            unit_estimated_cost=cost,
            responsible_employee_id=emp_prod.id,
            notes="Lote de demonstração",
        )
        db.add(batch)
        db.flush()
        apply_stock_movement(
            db,
            product=prod,
            origin_type="own_production",
            movement_type="production_in",
            quantity_delta=app_qty,
            unit_cost=cost,
            batch_code=batch.batch_code,
            reference_type="production_batch",
            reference_id=batch.id,
            actor=actor,
        )
        if lost_qty > 0:
            db.add(
                Occurrence(
                    occurrence_type="perda_producao",
                    sector="Produção",
                    occurred_at=now - timedelta(days=days_ago),
                    product_id=prod.id,
                    affected_quantity=lost_qty,
                    estimated_cost=(lost_qty * cost).quantize(Decimal("0.01")),
                    description=f"Sacos rompidos na selagem ({batch.batch_code})",
                    root_cause="Temperatura da seladora alta",
                    corrective_action="Regulado termostato da seladora",
                    status="resolvida",
                )
            )

    # 4. Fornecedor e Compra de Gelo de Terceiros (Revenda)
    sup = Supplier(
        name="Gelo Polar Atacadista",
        phone="(11) 3344-5566",
        whatsapp="11933445566",
        supplied_products_desc="Gelo 5kg e 10kg para complemento de pico",
        default_payment_condition="a_prazo_15d",
        lead_time_days=1,
    )
    db.add(sup)
    db.flush()

    pur = Purchase(
        purchase_number=1,
        supplier_id=sup.id,
        status="recebido",
        order_date=today - timedelta(days=5),
        received_at=now - timedelta(days=4),
        freight_amount=Decimal("30.00"),
        total_amount=Decimal("240.00"),
        payment_condition="a_prazo_15d",
        due_date=today + timedelta(days=10),
        items=[
            PurchaseItem(
                product_id=p5.id,
                quantity=Decimal("60.000"),
                unit_cost=Decimal("3.5000"),
                subtotal=Decimal("210.00"),
                origin_type="third_party",
            )
        ],
    )
    db.add(pur)
    db.flush()
    apply_stock_movement(
        db,
        product=p5,
        origin_type="third_party",
        movement_type="purchase_in",
        quantity_delta=Decimal("60.000"),
        unit_cost=Decimal("4.0000"),
        reference_type="purchase",
        reference_id=pur.id,
        actor=actor,
        notes="Compra revenda #1 (Demo)",
    )

    cat_revenda = db.scalar(
        select(ExpenseCategory).where(ExpenseCategory.name == "Compra de Mercadoria (Revenda)")
    )
    db.add(
        AccountPayable(
            supplier_id=sup.id,
            purchase_id=pur.id,
            expense_category_id=cat_revenda.id if cat_revenda else None,
            cost_center="Compras / Revenda",
            beneficiary_name=sup.name,
            description="Compra #1 — Gelo Revenda",
            issue_date=today - timedelta(days=5),
            due_date=today + timedelta(days=10),
            original_amount=Decimal("240.00"),
            paid_amount=Decimal("0.00"),
            status="aberta",
        )
    )

    # 5. Clientes CRM variados
    customers_data = [
        (
            "Supermercado Central",
            "mercado_mercearia",
            "11988112233",
            "Av. Paulista, 410",
            "Centro",
            "a_prazo",
        ),
        (
            "Bar & Espeto do Zé",
            "bar_restaurante",
            "11988223344",
            "Rua das Acácias, 85",
            "Jardim Sul",
            "a_vista",
        ),
        (
            "Churrascaria Brasa Viva",
            "bar_restaurante",
            "11988334455",
            "Av. Brasil, 1220",
            "Vila Nova",
            "a_prazo",
        ),
        (
            "Distribuidora Bebidas Norte",
            "distribuidor",
            "11988445566",
            "Rod. Norte Km 4",
            "Distrito Industrial",
            "a_prazo",
        ),
        ("Buffet Festa & Cia", "evento", "11988556677", "Rua Ipê, 210", "Centro", "a_vista"),
        ("Consumidor Balcão", "consumidor_final", None, None, "Balcão", "a_vista"),
    ]
    cust_objs: list[Customer] = []
    for cname, ctype, wa, addr, neigh, pay_cond in customers_data:
        c = Customer(
            name=cname,
            customer_type=ctype,
            whatsapp=wa,
            phone=wa,
            address=addr,
            neighborhood=neigh,
            city="São Paulo",
            default_payment_condition=pay_cond,
        )
        db.add(c)
        cust_objs.append(c)
    db.flush()

    db.add(
        CustomerCustomPrice(
            customer_id=cust_objs[0].id,
            product_id=p5.id,
            sale_type="all",
            unit_price=Decimal("6.80"),
            notes="Preço negociado mensalidade mercado",
        )
    )

    # 6. Contas Financeiras e Despesas (OPEX) + CAPEX R$ 30.000
    caixa = db.scalar(
        select(FinancialAccount).where(FinancialAccount.account_type == "caixa_fisico")
    )
    banco = db.scalar(select(FinancialAccount).where(FinancialAccount.account_type == "banco"))
    assert caixa and banco

    db.add(
        CapexInvestment(
            description="Máquina Everest + Câmara Fria + Adequação Elétrica",
            category="Maquinas e Equipamentos",
            acquired_at=today - timedelta(days=60),
            amount=Decimal("30000.00"),
            supplier_name="Everest Refrigeração",
            useful_life_months=60,
        )
    )

    cat_energia = db.scalar(
        select(ExpenseCategory).where(ExpenseCategory.name == "Energia Elétrica")
    )
    cat_agua = db.scalar(select(ExpenseCategory).where(ExpenseCategory.name == "Água"))
    cat_comb = db.scalar(select(ExpenseCategory).where(ExpenseCategory.name == "Combustível"))

    for benef, desc, cat, amt, days_due, paid in [
        ("Enel Energia", "Conta de Energia Fábrica", cat_energia, Decimal("890.00"), -2, True),
        ("Sabesp Água", "Consumo de Água Tratada", cat_agua, Decimal("310.00"), 5, False),
        ("Posto Estrela", "Diesel / Combustível Entregas", cat_comb, Decimal("260.00"), -1, True),
    ]:
        p_entry = AccountPayable(
            expense_category_id=cat.id if cat else None,
            cost_center="Fábrica / Logística",
            beneficiary_name=benef,
            description=desc,
            issue_date=today - timedelta(days=5),
            due_date=today + timedelta(days=days_due),
            original_amount=amt,
            paid_amount=amt if paid else Decimal("0.00"),
            status="paga" if paid else "aberta",
            last_paid_at=now - timedelta(days=1) if paid else None,
        )
        db.add(p_entry)
        db.flush()
        if paid:
            banco.current_balance -= amt
            db.add(
                FinancialTransaction(
                    account_id=banco.id,
                    direction="outflow",
                    amount=amt,
                    occurred_at=now - timedelta(days=1),
                    payment_method="pix",
                    description=f"Pagamento: {desc}",
                    expense_category_id=cat.id if cat else None,
                    reference_type="account_payable",
                    reference_id=str(p_entry.id),
                )
            )

    # 7. Veículo + Abastecimento
    veh = Vehicle(
        name="Fiorino Furgão 01",
        model="Fiat Fiorino Endurance",
        plate="GELO-2026",
        year=2023,
        capacity_kg=Decimal("650.00"),
        avg_km_per_liter=Decimal("9.50"),
        current_km=42350,
    )
    db.add(veh)
    db.flush()
    db.add(
        VehicleExpenseLog(
            vehicle_id=veh.id,
            log_type="abastecimento",
            log_date=today - timedelta(days=1),
            odometer_km=42350,
            liters=Decimal("42.00"),
            cost_amount=Decimal("260.00"),
            description="Tanque cheio rota semanal",
        )
    )

    # 8. Vendas distribuídas nos últimos 6 dias (com entregas e contas a receber/caixa real)
    sample_sales = [
        (
            0,
            "atacado",
            "whatsapp",
            "delivery",
            p5,
            Decimal("40"),
            Decimal("6.80"),
            "own_production",
            5,
            True,
            "entregue",
            "pix",
        ),
        (
            3,
            "distribuicao",
            "whatsapp",
            "delivery",
            p10,
            Decimal("35"),
            Decimal("10.00"),
            "own_production",
            4,
            True,
            "entregue",
            "transferencia",
        ),
        (
            1,
            "varejo",
            "balcao",
            "pickup",
            p5,
            Decimal("18"),
            Decimal("8.00"),
            "own_production",
            3,
            True,
            "entregue",
            "pix",
        ),
        (
            2,
            "atacado",
            "entrega_rota",
            "delivery",
            p10,
            Decimal("25"),
            Decimal("11.50"),
            "own_production",
            2,
            False,
            "entregue",
            "boleto",
        ),
        (
            4,
            "evento",
            "whatsapp",
            "delivery",
            p5,
            Decimal("30"),
            Decimal("7.50"),
            "third_party",
            1,
            True,
            "saiu_entrega",
            "pix",
        ),
        (
            0,
            "atacado",
            "whatsapp",
            "delivery",
            p5,
            Decimal("25"),
            Decimal("6.80"),
            "own_production",
            0,
            False,
            "pendente",
            "boleto",
        ),
        (
            5,
            "varejo",
            "balcao",
            "pickup",
            p10,
            Decimal("8"),
            Decimal("14.00"),
            "own_production",
            0,
            True,
            "entregue",
            "dinheiro",
        ),
    ]

    for idx, (
        c_idx,
        stype,
        ch,
        dmode,
        prod,
        qty,
        price,
        orig,
        days_ago,
        paid_now,
        deliv_status,
        pmethod,
    ) in enumerate(sample_sales, start=1):
        cust = cust_objs[c_idx]
        created_dt = now - timedelta(days=days_ago, hours=2)
        sub = (qty * price).quantize(Decimal("0.01"))
        cost_snap = Decimal("2.4000") if prod.id == p5.id else Decimal("4.2000")
        if orig == "third_party":
            cost_snap = Decimal("4.0000")

        ord_obj = Order(
            order_number=idx,
            customer_id=cust.id,
            sale_type=stype,
            channel=ch,
            delivery_mode=dmode,
            status="entregue" if deliv_status == "entregue" else "confirmado",
            payment_condition="a_vista" if paid_now else "a_prazo",
            payment_method=pmethod,
            due_date=today - timedelta(days=2) if idx == 4 else today + timedelta(days=7),
            delivery_address=cust.address,
            subtotal_amount=sub,
            total_amount=sub,
            stock_state="deducted",
            is_recurring=c_idx in (0, 2, 3),
            created_at=created_dt,
            updated_at=created_dt,
            items=[
                OrderItem(
                    product_id=prod.id,
                    origin_type=orig,
                    quantity=qty,
                    unit_price=price,
                    subtotal=sub,
                    unit_cost_snapshot=cost_snap,
                    cost_confidence="measured",
                )
            ],
        )
        db.add(ord_obj)
        db.flush()

        apply_stock_movement(
            db,
            product=prod,
            origin_type=orig,
            movement_type="sale_out",
            quantity_delta=-qty,
            unit_cost=cost_snap,
            reference_type="order",
            reference_id=ord_obj.id,
            actor=actor,
            notes=f"Venda Demo #{idx}",
        )

        if dmode == "delivery":
            db.add(
                Delivery(
                    order_id=ord_obj.id,
                    vehicle_id=veh.id,
                    driver_employee_id=emp_driver.id,
                    address=cust.address,
                    region=cust.neighborhood,
                    scheduled_at=created_dt + timedelta(hours=3),
                    prep_started_at=created_dt + timedelta(minutes=10),
                    dispatched_at=created_dt + timedelta(minutes=25)
                    if deliv_status in ("saiu_entrega", "entregue")
                    else None,
                    delivered_at=created_dt + timedelta(minutes=65)
                    if deliv_status == "entregue"
                    else None,
                    status=deliv_status,
                    is_on_time=True if deliv_status == "entregue" else None,
                    estimated_cost=Decimal("18.00"),
                )
            )

        rec = AccountReceivable(
            order_id=ord_obj.id,
            customer_id=cust.id,
            installment_no=1,
            description=f"Pedido #{idx} — {cust.name}",
            issue_date=created_dt.date(),
            due_date=ord_obj.due_date or today,
            payment_method=pmethod,
            original_amount=sub,
            paid_amount=sub if paid_now else Decimal("0.00"),
            status="recebida" if paid_now else "aberta",
            last_settled_at=created_dt if paid_now else None,
        )
        db.add(rec)
        db.flush()

        if paid_now:
            target_acc = caixa if pmethod == "dinheiro" else banco
            target_acc.current_balance += sub
            db.add(
                FinancialTransaction(
                    account_id=target_acc.id,
                    direction="inflow",
                    amount=sub,
                    occurred_at=created_dt,
                    payment_method=pmethod,
                    description=f"Recebimento Pedido #{idx}",
                    reference_type="account_receivable",
                    reference_id=str(rec.id),
                )
            )

    # 9. Metas e Tarefas Operacionais (Agenda)
    month_start = today.replace(day=1)
    month_end = (month_start + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    db.add_all(
        [
            Goal(
                title="Meta Faturamento Mensal",
                metric_key="revenue",
                target_value=Decimal("3000.00"),
                unit="BRL",
                period_start=month_start,
                period_end=month_end,
                polarity="higher_better",
            ),
            Goal(
                title="Pontualidade nas Entregas",
                metric_key="on_time_pct",
                target_value=Decimal("95.00"),
                unit="%",
                period_start=month_start,
                period_end=month_end,
                polarity="higher_better",
                pace_mode="absolute",
            ),
            Goal(
                title="Limite de Perdas Produtivas",
                metric_key="loss_pct",
                target_value=Decimal("3.00"),
                unit="%",
                period_start=month_start,
                period_end=month_end,
                polarity="lower_better",
                pace_mode="absolute",
            ),
        ]
    )

    db.add_all(
        [
            OperationalTask(
                title="Produzir 100 sacos de 5 kg (câmara)",
                category="producao",
                due_date=today,
                priority="alta",
                status="pendente",
                assigned_employee_id=emp_prod.id,
            ),
            OperationalTask(
                title="Entrega Supermercado Central (25x 5kg)",
                category="entrega",
                due_date=today,
                priority="alta",
                status="pendente",
                assigned_employee_id=emp_driver.id,
            ),
            OperationalTask(
                title="Pagar Sabesp Água (R$ 310,00)",
                category="financeiro",
                due_date=today + timedelta(days=5),
                priority="media",
                status="pendente",
            ),
        ]
    )

    record_audit_log(
        db,
        actor_user_id=actor.id if actor else None,
        entity_type="demo_seed",
        entity_id="default",
        action="seed_demo",
        new_values={"orders_created": len(sample_sales)},
    )
    db.commit()
    return {"status": "seeded", "orders_created": len(sample_sales)}
