# Build context: repo root (docker build -f api/Dockerfile .)
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app
COPY api/pyproject.toml api/uv.lock* ./
RUN uv sync --no-dev --no-install-project --frozen
COPY api/app ./app
COPY config ./config
# Pre-download the BGE embedding model at build time (OQ 16: ship model in the image).
# fastembed caches here; this layer is cached between builds when deps don't change.
ENV FASTEMBED_CACHE_PATH=/app/.fastembed_cache
RUN .venv/bin/python -c \
    "from fastembed import TextEmbedding; list(TextEmbedding('BAAI/bge-small-en-v1.5').embed(['warmup']))"
ENV PATH="/app/.venv/bin:$PATH"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
