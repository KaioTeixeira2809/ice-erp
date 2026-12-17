from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

import app.core.all_models  # noqa: F401
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.modules.iam.catalog import seed_iam_and_settings
from app.modules.iam.router import auth_router, iam_router
from app.modules.settings.router import settings_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Semeia permissões, perfis padrão e configurações caso as tabelas já existam
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        seed_iam_and_settings(db)
    except Exception:
        # Em ambiente recém-subido antes das migrações, não impede inicialização do processo
        db.rollback()
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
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

    app.include_router(auth_router, prefix=settings.api_v1_prefix)
    app.include_router(iam_router, prefix=settings.api_v1_prefix)
    app.include_router(settings_router, prefix=settings.api_v1_prefix)

    return app


app = create_app()
