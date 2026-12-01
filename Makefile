.PHONY: dev test eval lint migrate seed e2e e2e-real bedrock-check bedrock-invoke demo-api demo-web demo demo-fake demo-stop demo-seed library-export library-import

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

# Real-mode Playwright tests against a local API (fake model only; no AWS; uses the test DB).
# Requires: docker compose up -d db  and  REAL_ADMIN_PASSWORD set.
# Creates a throwaway admin for the test run; run make migrate first on a fresh DB.
# RATE_LIMIT_PER_MINUTE=60 is set automatically so the serial test suite does not get throttled.
e2e-real:
	@test -n "$(REAL_ADMIN_PASSWORD)" || { printf '\n  Set REAL_ADMIN_PASSWORD before running.\n\n'; exit 1; }
	docker compose up -d db
	@printf 'Creating test admin...\n'
	cd api && AUTH_MODE=local uv run python -m app.users create-admin \
	  real.admin@example.org "$(REAL_ADMIN_PASSWORD)" 2>/dev/null || true
	@printf 'Starting API (fake model, rate limit 60/min)...\n'
	bash -c 'cd api && AUTH_MODE=local QA_ENABLED=true LLM_MODE=fake \
	  RATE_LIMIT_PER_MINUTE=60 CORS_ORIGINS=http://localhost:5175 \
	  uv run uvicorn app.main:app --port 8001 >> /tmp/e2e-api.log 2>&1 & echo $$! > /tmp/e2e-api.pid'
	sleep 3
	@printf 'Running Playwright real-mode tests...\n'
	cd web && REAL_ADMIN_EMAIL=real.admin@example.org \
	  REAL_ADMIN_PASSWORD="$(REAL_ADMIN_PASSWORD)" npm run e2e:real; \
	  STATUS=$$?; kill $$(cat /tmp/e2e-api.pid) 2>/dev/null || true; exit $$STATUS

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

# ---- One-command demo launcher (use demo-fake for local testing without AWS) ----
# Saves background PIDs to .demo/ so make demo-stop can clean up.
# Logs: .demo/api.log and .demo/web.log
DEMO_DIR := .demo

demo:
	@aws sts get-caller-identity --profile sor-dev --no-cli-pager >/dev/null 2>&1 || \
	  { printf '\n  AWS credentials not found.\n  Run: aws sso login --profile sor-dev\n\n'; exit 1; }
	@$(MAKE) _demo-launch DEMO_LLM=bedrock

demo-fake:
	@$(MAKE) _demo-launch DEMO_LLM=fake

demo-stop:
	-pkill -f "uvicorn app.main:app --port 8001" 2>/dev/null || true
	-pkill -f "vite.*5175" 2>/dev/null || true
	-docker compose stop db
	@printf '  Demo stopped.\n'

demo-seed:
	cd api && AUTH_MODE=local uv run python -m app.demo_seed

DEMO_LLM ?= fake

_demo-launch:
	mkdir -p $(DEMO_DIR)
	docker compose up -d db
	@echo "Seeding demo data..."
	cd api && AUTH_MODE=local LLM_MODE=$(DEMO_LLM) uv run python -m app.demo_seed
	@echo "Starting API..."
	bash -c 'cd api && AWS_PROFILE=sor-dev AUTH_MODE=local QA_ENABLED=true MODEL_SET=hub_target \
	  LLM_MODE=$(DEMO_LLM) CORS_ORIGINS=http://localhost:5175 DAILY_MODEL_CALL_CAP=200 \
	  BEDROCK_GENERATION_MODEL_ID=us.anthropic.claude-sonnet-4-5-20250929-v1:0 \
	  BEDROCK_CLAIM_CHECK_MODEL_ID=$(CLAIM_CHECK_MODEL) BEDROCK_REGION=us-east-1 \
	  uv run uvicorn app.main:app --port 8001 >> ../$(DEMO_DIR)/api.log 2>&1 & echo $$! > $(DEMO_DIR)/api.pid'
	sleep 4
	@echo "Starting web..."
	bash -c 'cd web && VITE_API_MODE=real VITE_API_URL=http://localhost:8001 \
	  npm run dev -- --port 5175 --strictPort >> ../$(DEMO_DIR)/web.log 2>&1 & echo $$! > $(DEMO_DIR)/web.pid'
	sleep 2
	@printf '\n  Demo running: http://localhost:5175\n  Logs: $(DEMO_DIR)/api.log  $(DEMO_DIR)/web.log\n  To stop: make demo-stop\n\n'

# Research library for teammates: approved, retrievable sources + passages + embeddings -> data/local/library.sql
# (gitignored; licensed text, repo is public: never commit). Import needs: docker compose up -d db && make migrate
library-export:
	scripts/library.sh export

library-import:
	scripts/library.sh import
