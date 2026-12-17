# Sistema Integrado de Gestão — Empresa de Gelo (ICE ERP)

Plataforma web modular para gestão integrada de fabricação, compra para revenda, estoque por origem, logística de entregas, comercial/CRM, financeiro, custos, CAPEX/ROI/Payback, metas e inteligência gerencial.

## Estrutura do Repositório

- `backend/` — API REST em Python (`FastAPI` + `SQLAlchemy 2.0` + `Alembic` + `PostgreSQL`)
- `frontend/` — Aplicação Web/PWA responsiva (`React` + `TypeScript` + `Vite` + `Tailwind CSS`)
- `docs/` — Decisões arquiteturais (ADRs) e documentação técnica

## Execução Rápida no Windows (1 clique)

- **Em um computador novo (1ª vez após clonar do GitHub):** execute `Instalar-Primeiro-Uso.bat` (cria `.venv`, instala dependências Python/Node, prepara o banco e já abre o sistema).
- **Nos próximos usos:** dê um duplo clique em `Iniciar-ICE-ERP.bat` na raiz da pasta do projeto. O script prepara o ambiente, atualiza o banco local, sobe backend e frontend e abre `http://localhost:5173` automaticamente na tela inicial (para cadastrar o primeiro administrador ou fazer login).

Para encerrar os servidores, execute `Parar-ICE-ERP.bat`.

## Execução Local Manual (Backend)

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
