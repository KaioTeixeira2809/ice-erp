# ADR-0001: Arquitetura Inicial e Regras Fundamentais (Fase 1)

- **Data:** 2026-12-17
- **Status:** Aceito

## Contexto

O sistema precisa integrar operação comercial, produção própria, revenda de terceiros, estoque, logística, financeiro, custos, CAPEX/ROI/Payback e inteligência gerencial com consistência transacional estrita e baixo custo operacional inicial.

## Decisões

1. **Monólito Modular Orientado a Domínio:** Backend em Python (`FastAPI` + `SQLAlchemy 2.0` + `Alembic`) com separação clara entre API, serviços de domínio/casos de uso e persistência.
2. **Frontend SPA/PWA Responsivo:** `React + TypeScript + Vite + Tailwind CSS`, hospedado em Cloudflare Pages (sem restrição comercial no plano gratuito).
3. **Banco de Dados Relacional Único (`PostgreSQL`):** Uso obrigatório de tipos decimais exatos (`NUMERIC`), bloqueio otimista/pessimista em movimentações de estoque e chaves de idempotência (`idempotency_keys`).
4. **Momento Padrão de Baixa de Estoque (Configurável em `company_settings`):**
   - Padrão: **Reserva na confirmação** do pedido e **baixa física na expedição/entrega** (para entrega programada) ou baixa imediata em **venda direta no balcão**.
5. **Política de Saldo Negativo (Configurável em `company_settings`):**
   - Padrão: **Bloqueado** para usuários comuns; permitido apenas com permissão explícita `inventory:allow_negative_override` e justificativa obrigatória para conciliação posterior.
6. **RBAC Dinâmico e Auditoria Imutável:** Permissões granulares (`recurso:acao`) configuráveis via banco e trilha `audit_logs` com estado anterior e posterior (`JSONB`).
