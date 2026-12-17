"""Importa todos os modelos SQLAlchemy para descoberta automática pelo Alembic."""

from app.core.audit import AuditLog, IdempotencyRecord  # noqa: F401
from app.modules.catalog.models import (  # noqa: F401
    CustomerCustomPrice,
    Product,
    ProductCategory,
)
from app.modules.crm.models import Customer  # noqa: F401
from app.modules.finance.models import (  # noqa: F401
    AccountPayable,
    AccountReceivable,
    ExpenseCategory,
    FinancialAccount,
    FinancialTransaction,
)
from app.modules.goals.models import Goal  # noqa: F401
from app.modules.iam.models import (  # noqa: F401
    Employee,
    Permission,
    RefreshToken,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.modules.inventory.models import (  # noqa: F401
    InventoryBalance,
    InventoryCount,
    InventoryCountItem,
    InventoryMovement,
    StorageLocation,
)
from app.modules.investments.models import (  # noqa: F401
    CapexInvestment,
    CostAllocationConfig,
)
from app.modules.logistics.models import (  # noqa: F401
    Delivery,
    Vehicle,
    VehicleExpenseLog,
)
from app.modules.planning.models import Notification, OperationalTask  # noqa: F401
from app.modules.production.models import (  # noqa: F401
    Machine,
    MachineMaintenance,
    ProductionBatch,
    ProductionConsumption,
    ProductionPlan,
)
from app.modules.purchasing.models import (  # noqa: F401
    Purchase,
    PurchaseItem,
    Supplier,
)
from app.modules.quality.models import Occurrence  # noqa: F401
from app.modules.sales.models import Order, OrderItem  # noqa: F401
from app.modules.settings.models import CompanySettings  # noqa: F401
