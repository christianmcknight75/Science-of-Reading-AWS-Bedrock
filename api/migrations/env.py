from alembic import context
from sqlalchemy import create_engine

from app.config import get_settings

# DATABASE_URL locally; on AWS the DB_* variables injected from Secrets Manager (see app/config.py)
url = get_settings().database_url.replace("postgresql://", "postgresql+psycopg://", 1)


def run_migrations_online() -> None:
    engine = create_engine(url)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=None)
        with context.begin_transaction():
            context.run_migrations()


run_migrations_online()
