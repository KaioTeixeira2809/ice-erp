from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.models import Product, ProductCategory
from app.modules.finance.models import ExpenseCategory, FinancialAccount
from app.modules.inventory.models import StorageLocation
from app.modules.investments.models import CostAllocationConfig


def seed_operational_defaults(db: Session) -> None:
    """Semeia cadastros estruturais iniciais (locais, produtos 5/10kg, contas e categorias)."""
    default_locations = [
        ("CAMARA_PROPRIA", "Câmara Fria Própria", "cold_room", True),
        ("FREEZER_REVENDA", "Freezer Revenda Terceiros", "freezer", False),
        ("DEPOSITO_INSUMOS", "Depósito de Embalagens e Insumos", "warehouse", False),
    ]
    for code, name, loc_type, is_def in default_locations:
        if db.scalar(select(StorageLocation).where(StorageLocation.code == code)) is None:
            db.add(
                StorageLocation(
                    code=code,
                    name=name,
                    location_type=loc_type,
                    is_default=is_def,
                )
            )

    cat_ice = db.scalar(select(ProductCategory).where(ProductCategory.name == "Gelo Ensacado"))
    if cat_ice is None:
        cat_ice = ProductCategory(
            name="Gelo Ensacado",
            description="Produtos principais comercializados pela empresa",
        )
        db.add(cat_ice)
        db.flush()

    cat_supply = db.scalar(
        select(ProductCategory).where(ProductCategory.name == "Embalagens e Insumos")
    )
    if cat_supply is None:
        cat_supply = ProductCategory(
            name="Embalagens e Insumos",
            description="Sacos plásticos, lacres e insumos produtivos",
        )
        db.add(cat_supply)
        db.flush()

    initial_products = [
        {
            "sku": "GELO-5KG",
            "name": "Saco de Gelo 5 kg",
            "category_id": cat_ice.id,
            "item_type": "finished_ice",
            "unit": "saco",
            "weight_kg": Decimal("5.000"),
            "packaging_desc": "Saco plástico 5 kg",
            "estimated_cost": Decimal("2.5000"),
            "default_price": Decimal("8.00"),
            "wholesale_price": Decimal("6.50"),
            "distributor_price": Decimal("5.50"),
            "min_suggested_price": Decimal("5.00"),
            "min_stock": Decimal("50.000"),
            "available_origins": "both",
        },
        {
            "sku": "GELO-10KG",
            "name": "Saco de Gelo 10 kg",
            "category_id": cat_ice.id,
            "item_type": "finished_ice",
            "unit": "saco",
            "weight_kg": Decimal("10.000"),
            "packaging_desc": "Saco plástico 10 kg",
            "estimated_cost": Decimal("4.5000"),
            "default_price": Decimal("14.00"),
            "wholesale_price": Decimal("11.50"),
            "distributor_price": Decimal("10.00"),
            "min_suggested_price": Decimal("9.00"),
            "min_stock": Decimal("40.000"),
            "available_origins": "both",
        },
        {
            "sku": "EMB-5KG",
            "name": "Embalagem Plástica 5 kg",
            "category_id": cat_supply.id,
            "item_type": "packaging",
            "unit": "un",
            "weight_kg": Decimal("0.020"),
            "packaging_desc": "Fardo / unidade",
            "estimated_cost": Decimal("0.3500"),
            "default_price": Decimal("0.00"),
            "min_stock": Decimal("200.000"),
            "available_origins": "third_party",
        },
        {
            "sku": "EMB-10KG",
            "name": "Embalagem Plástica 10 kg",
            "category_id": cat_supply.id,
            "item_type": "packaging",
            "unit": "un",
            "weight_kg": Decimal("0.035"),
            "packaging_desc": "Fardo / unidade",
            "estimated_cost": Decimal("0.5500"),
            "default_price": Decimal("0.00"),
            "min_stock": Decimal("200.000"),
            "available_origins": "third_party",
        },
    ]
    for prod_data in initial_products:
        if db.scalar(select(Product).where(Product.sku == prod_data["sku"])) is None:
            db.add(Product(**prod_data))

    for acc_name, acc_type in [
        ("Caixa Físico", "caixa_fisico"),
        ("Conta Bancária Principal", "banco"),
    ]:
        if db.scalar(select(FinancialAccount).where(FinancialAccount.name == acc_name)) is None:
            db.add(FinancialAccount(name=acc_name, account_type=acc_type))

    default_expense_categories = [
        ("Energia Elétrica", "variable", "direct"),
        ("Água", "variable", "direct"),
        ("Embalagens", "variable", "direct"),
        ("Combustível", "variable", "direct"),
        ("Manutenção", "variable", "indirect"),
        ("Aluguel", "fixed", "indirect"),
        ("Internet e Telefonia", "fixed", "indirect"),
        ("Folha de Pagamento", "fixed", "indirect"),
        ("Impostos e Encargos", "variable", "indirect"),
        ("Materiais Operacionais", "variable", "indirect"),
        ("Despesas Administrativas", "fixed", "indirect"),
        ("Compra de Mercadoria (Revenda)", "variable", "direct"),
    ]
    for name, behavior, nature in default_expense_categories:
        if db.scalar(select(ExpenseCategory).where(ExpenseCategory.name == name)) is None:
            db.add(
                ExpenseCategory(
                    name=name,
                    cost_behavior=behavior,
                    cost_nature=nature,
                    is_system=True,
                )
            )

    if (
        db.scalar(
            select(CostAllocationConfig).where(CostAllocationConfig.singleton_key == "default")
        )
        is None
    ):
        db.add(CostAllocationConfig(singleton_key="default"))

    db.commit()
