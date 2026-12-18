# Publicação Gratuita da Vylire na Internet (Neon + Render + Vercel)

Este guia coloca a plataforma **Vylire** online gratuitamente, usando seu repositório no GitHub (`KaioTeixeira2809/ice-erp`), para qualquer pessoa autorizada acessar pelo navegador do PC ou celular.

---

## Arquitetura Gratuita Recomendada

1. **Banco de dados PostgreSQL:** **Neon** (`neon.tech`) ou **Supabase** (`supabase.com`)
   - Armazena os dados de forma permanente na nuvem (plano gratuito: até 0,5 GB no Neon).
2. **Backend (`FastAPI`):** **Render** (`render.com`) — plano **Free**
   - Limite do plano gratuito: o servidor hiberna após 15 min sem acessos e demora cerca de 30–50 segundos para acordar na primeira requisição.
3. **Frontend (`React/Vite`):** **Vercel** (`vercel.com`) — plano **Hobby (gratuito)**

---

## Passo 1 — Criar o banco PostgreSQL gratuito (Neon)

1. Acesse **https://neon.tech** e entre com sua conta do GitHub.
2. Crie um projeto (ex: `vylire-prod`, região **US East** ou **São Paulo/AWS** se disponível).
3. Na tela inicial do projeto, clique em **Connect** e copie a **Connection String** (parecida com:
   `postgresql://neondb_owner:SENHA@ep-xxxx.neon.tech/neondb?sslmode=require`).
4. Guarde essa URL para o Passo 2.

---

## Passo 2 — Publicar o Backend no Render

1. Acesse **https://dashboard.render.com** e faça login com o **GitHub**.
2. Clique em **New +** → **Web Service** (ou **Blueprint**, já que o arquivo `render.yaml` está na raiz do repositório).
3. Se escolher **Web Service** manualmente, selecione o repositório `KaioTeixeira2809/ice-erp` e configure:
   - **Name:** `vylire-api`
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Instance Type:** `Free`
4. Em **Environment Variables**, adicione:
   - `APP_ENV` = `production`
   - `PYTHON_VERSION` = `3.12.8`
   - `DATABASE_URL` = *(cole a Connection String do Neon do Passo 1)*
   - `JWT_SECRET_KEY` = *(clique em "Generate" ou coloque uma frase aleatória com 40+ caracteres)*
   - `COOKIE_SECURE` = `true`
   - `COOKIE_SAMESITE` = `none`
   - `CORS_ORIGINS` = `http://localhost:5173` *(atualizaremos com a URL do Vercel no Passo 4)*
5. Clique em **Deploy Web Service** e aguarde concluir.
6. Quando ficar **Live**, copie a URL gerada pelo Render (ex: `https://vylire-api.onrender.com`).
7. Teste abrindo `https://SUA-URL-DO-RENDER.onrender.com/api/v1/health` — deve responder `{"status":"ok","env":"production"}`.

---

## Passo 3 — Publicar o Frontend no Vercel

1. Acesse **https://vercel.com** e faça login com o **GitHub**.
2. Clique em **Add New...** → **Project** e importe o repositório `KaioTeixeira2809/ice-erp`.
3. Em **Configure Project**:
   - **Framework Preset:** `Vite`
   - **Root Directory:** clique em **Edit** e escolha `frontend`
4. Abra **Environment Variables** e adicione:
   - **Name:** `VITE_API_BASE_URL`
   - **Value:** `https://SUA-URL-DO-RENDER.onrender.com` *(sem barra no final)*
5. Clique em **Deploy**.
6. Ao finalizar, o Vercel gerará o link oficial do site (ex: `https://vylire-erp.vercel.app`).

---

## Passo 4 — Liberar o CORS do Vercel no Render

1. Volte ao painel do **Render** → seu serviço `vylire-api` → **Environment**.
2. Edite a variável `CORS_ORIGINS` e coloque a URL exata do Vercel (ex: `https://vylire-erp.vercel.app`).
3. Salve as alterações (o Render reinicia o backend em ~1 minuto).

---

## Passo 5 — Primeiro acesso e envio para seu amigo

1. Abra o link do Vercel no navegador.
2. *(Na primeira abertura após alguns minutos parado, aguarde ~40s se o Render estiver acordando.)*
3. Cadastre o usuário administrador inicial da **Vylire**.
4. Para popular dados de demonstração rapidamente, acesse **Sistema → Configurações** e clique em **Carregar Dados Fictícios**.
5. Mande o **link do Vercel** (e um login criado em **Sistema → Equipe & Perfis**, se quiser acessos separados) para o seu amigo acessar do PC ou celular dele.
