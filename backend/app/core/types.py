import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# Usa JSONB nativo no PostgreSQL e JSON padrão no SQLite (para testes locais rápidos)
JSONDict = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")
