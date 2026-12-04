# Build context: repo root (docker build -f api/Dockerfile .)
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
# psql: used by the one-off library import task (python -m app.ops library-import)
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY api/pyproject.toml api/uv.lock* ./
RUN uv sync --no-dev --no-install-project --frozen
COPY api/app ./app
# The training-file upload cuts text with the same chunker the research ingest uses
COPY ingest/sor_ingest/__init__.py ./ingest/sor_ingest/__init__.py
COPY ingest/sor_ingest/chunking.py ./ingest/sor_ingest/chunking.py
COPY api/seed ./seed
COPY api/alembic.ini ./alembic.ini
COPY api/migrations ./migrations
COPY scripts/library_upsert.sql ./scripts/library_upsert.sql
COPY config /config
# Pre-download the BGE embedding model at build time (OQ 16: ship model in the image).
# fastembed caches here; this layer is cached between builds when deps don't change.
ENV FASTEMBED_CACHE_PATH=/app/.fastembed_cache
RUN .venv/bin/python -c \
    "from fastembed import TextEmbedding; list(TextEmbedding('BAAI/bge-small-en-v1.5').embed(['warmup']))"
ENV PATH="/app/.venv/bin:$PATH"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
