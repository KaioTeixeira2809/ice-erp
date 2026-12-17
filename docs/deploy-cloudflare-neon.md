# Guia de Publicação Online (Custo Zero / Baixo Custo — Compatível com Uso Comercial)

## 1. Banco de Dados (Neon Postgres)
1. Crie uma conta gratuita em `neon.tech` e um projeto PostgreSQL na região mais próxima (`us-east-1` ou `sa-east-1`).
2. Copie a `DATABASE_URL` (`postgresql+psycopg://...sslmode=require`).
3. Execute as migrações uma única vez a partir do diretório `backend`:
   ```powershell
   $env:DATABASE_URL="postgresql+psycopg://..."
   .\.venv\Scripts\alembic.exe upgrade head
   ```

## 2. Frontend Web / PWA (Cloudflare Pages)
1. Conecte o repositório GitHub no **Cloudflare Pages** (uso comercial permitido no plano gratuito).
2. Configure:
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Variável de ambiente: `VITE_API_BASE_URL=https://api.seudominio.com.br/api/v1`

## 3. Backend API (FastAPI)
- Suba em **Oracle Cloud Always Free** (Docker/systemd), **Railway** ou **Render/VPS**:
  - `APP_ENV=production`
  - `COOKIE_SECURE=true`
  - `JWT_SECRET_KEY=<chave aleatória >= 32 caracteres>`
  - `CORS_ORIGINS=https://app.seudominio.com.br`
  - Comando: `uvicorn app.main:app --host 0.0.0.0 --port 8000`

## 4. Backups Automáticos (Cloudflare R2)
- Crie um bucket privado `ice-erp-backups` no Cloudflare R2 (10 GB grátis/mês).
- Cadastre os secrets `DATABASE_URL`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY` no GitHub Actions para ativar [.github/workflows/backup-r2.yml](file:///c:/Users/kaiocelestino/Desktop/ICE/.github/workflows/backup-r2.yml).
