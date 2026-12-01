.PHONY: dev test eval lint migrate seed e2e bedrock-check bedrock-invoke demo-api demo-web

dev:
	docker compose up --build

test:
	cd api && uv run pytest
	cd ingest && uv run pytest -q
	cd web && npm test --if-present

# Free: router + retrieval checks, no model call. Full pipeline: add --mode fake (stand-in model) or
# --mode live --live (spends money; also needs SOR_ALLOW_LIVE_MODEL_CALLS=1, only after approval).
eval:
	cd api && uv run python ../evals/run.py --mode retrieval

lint:
	cd api && uv run ruff check . && uv run ruff format --check . && uv run mypy app tests ../evals
	cd ingest && uv run ruff check . && uv run ruff format --check . && uv run mypy sor_ingest tests
	cd web && npm run lint && npm run typecheck && npm run format:check

# Needs the database: docker compose up -d db
migrate:
	cd api && uv run alembic upgrade head

seed:
	cd api && uv run python -m app.seed myths

# Accessibility + admin page tests (API is mocked; first run: cd web && npx playwright install chromium)
e2e:
	cd web && npm run e2e

# Is the Hub's Claude access working? Read-only and free. Sign in first: aws sso login --profile sor-dev
# Add the tiny test calls with:  make bedrock-invoke   (needs SOR_ALLOW_LIVE_MODEL_CALLS=1; a few cents)
# (`make bedrock-check --invoke` does not work: make would read --invoke as its own option.)
bedrock-check:
	cd api && uv run python -m app.bedrock_check $(ARGS)

bedrock-invoke:
	cd api && uv run python -m app.bedrock_check --invoke

# ---- Local demo with the real Hub models (needs: aws sso login --profile sor-dev; docker compose up -d db) ----
# One terminal each:  make demo-api   then   make demo-web   -> http://localhost:5175
# The claim check uses Haiku 4.5 until the Hub enables Haiku 5.5 (OPEN_QUESTIONS 15). To try 5.5 later:
#   make demo-api CLAIM_CHECK_MODEL=<the Haiku 5.5 profile id from make bedrock-check>
CLAIM_CHECK_MODEL ?= us.anthropic.claude-haiku-4-5-20251001-v1:0
demo-api:
	cd api && AWS_PROFILE=sor-dev AUTH_MODE=local QA_ENABLED=true MODEL_SET=hub_target \
	  BEDROCK_GENERATION_MODEL_ID=us.anthropic.claude-sonnet-4-5-20250929-v1:0 \
	  BEDROCK_CLAIM_CHECK_MODEL_ID=$(CLAIM_CHECK_MODEL) \
	  BEDROCK_REGION=us-east-1 DAILY_MODEL_CALL_CAP=200 CORS_ORIGINS=http://localhost:5175 \
	  uv run uvicorn app.main:app --port 8001

demo-web:
	cd web && VITE_API_MODE=real VITE_API_URL=http://localhost:8001 npm run dev -- --port 5175 --strictPort
