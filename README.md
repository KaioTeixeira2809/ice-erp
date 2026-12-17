# Sistema Integrado de Gestão — Empresa de Gelo (ICE ERP)

Plataforma web modular para gestão integrada de fabricação, compra para revenda, estoque por origem, logística de entregas, comercial/CRM, financeiro, custos, CAPEX/ROI/Payback, metas e inteligência gerencial.

## Estrutura do Repositório

- `backend/` — API REST em Python (`FastAPI` + `SQLAlchemy 2.0` + `Alembic` + `PostgreSQL`)
- `frontend/` — Aplicação Web/PWA responsiva (`React` + `TypeScript` + `Vite` + `Tailwind CSS`)
- `docs/` — Decisões arquiteturais (ADRs) e documentação técnica

## Execução Local (Backend)

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
copy .env.example .env
alembic upgrade head
uvicorn app.main:app --reload
```

## Execução de Testes (Backend)

```powershell
cd backend
.\.venv\Scripts\pytest
```
