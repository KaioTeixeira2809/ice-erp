from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

import app.core.all_models  # noqa: F401
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.modules.automation.router import automation_router
from app.modules.catalog.router import catalog_router
from app.modules.crm.router import crm_router
from app.modules.finance.router import finance_router
from app.modules.goals.router import goals_router
from app.modules.iam.catalog import seed_iam_and_settings
from app.modules.iam.router import auth_router, iam_router
from app.modules.inventory.router import inventory_router
from app.modules.investments.router import investments_router
from app.modules.logistics.router import logistics_router
from app.modules.planning.router import planning_router
from app.modules.portal.router import portal_router
from app.modules.production.router import production_router
from app.modules.purchasing.router import purchasing_router
from app.modules.quality.router import quality_router
from app.modules.reports.router import reports_router
from app.modules.sales.router import sales_router
from app.modules.settings.router import settings_router
from app.modules.settings.seed import seed_operational_defaults


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Semeia permissões, perfis, configurações e cadastros estruturais caso as tabelas existam
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        seed_iam_and_settings(db)
        seed_operational_defaults(db)
    except Exception:
        db.rollback()
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.2.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get(f"{settings.api_v1_prefix}/health", tags=["Sistema"])
    def healthcheck() -> dict[str, str]:
        return {"status": "ok", "env": settings.app_env}

    for router in (
        auth_router,
        iam_router,
        settings_router,
        catalog_router,
        crm_router,
        purchasing_router,
        production_router,
        inventory_router,
        sales_router,
        logistics_router,
        quality_router,
        finance_router,
        investments_router,
        goals_router,
        planning_router,
        reports_router,
        automation_router,
        portal_router,
    ):
        app.include_router(router, prefix=settings.api_v1_prefix)

    return app


app = create_app()
