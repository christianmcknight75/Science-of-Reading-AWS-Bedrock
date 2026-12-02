.PHONY: help dev test eval lint migrate seed e2e e2e-real bedrock-check bedrock-invoke \
        start start-practice stop live-check live-eval library-export library-import

# ---- Help ----------------------------------------------------------------
# Print this list.
help:
	@printf '\nReading Helper — available targets\n\n'
	@printf '  Local development\n'
	@printf '    make start           Run with real models (needs: aws sso login --profile sor-dev)\n'
	@printf '    make start-practice  Run with stand-in model — no AWS, no cost\n'
	@printf '    make stop            Stop the website, API, and database\n'
	@printf '    make dev             docker compose up --build (database + API together)\n'
	@printf '\n  Tests and quality\n'
	@printf '    make test            API tests + ingest tests + web build check\n'
	@printf '    make lint            ruff, mypy, eslint, tsc, Prettier\n'
	@printf '    make e2e             Playwright + axe accessibility tests (mocked API)\n'
	@printf '    make e2e-real        Playwright against a local API with fake model\n'
	@printf '\n  Eval (research quality)\n'
	@printf '    make eval            Free: router + retrieval checks only\n'
	@printf '    make live-check      15 questions against real models (a few cents)\n'
	@printf '    make live-eval       Full eval set against real models (up to $$50)\n'
	@printf '\n  AWS / Bedrock\n'
	@printf '    make bedrock-check   Verify Hub model access (read-only, free)\n'
	@printf '    make bedrock-invoke  Send one test call to each model (a few cents)\n'
	@printf '\n  Database\n'
	@printf '    make migrate         Run Alembic migrations\n'
	@printf '    make seed            Seed myths into the database\n'
	@printf '    make library-export  Export research library to data/local/library.sql\n'
	@printf '    make library-import  Import library from data/local/library.sql\n'
	@printf '\n'

# ---- Development --------------------------------------------------------
dev:
	docker compose up --build

# ---- Tests and quality --------------------------------------------------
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
	@printf 'Creating test admin (skipped if it already exists)...\n'
	cd api && REAL_ADMIN_PASSWORD="$(REAL_ADMIN_PASSWORD)" uv run python -c "import os, psycopg; from psycopg.rows import dict_row; from app.users import create_admin; from app.config import get_settings; c = psycopg.connect(get_settings().database_url, row_factory=dict_row); create_admin(c, email='real.admin@example.org', name='Test Admin', district='Test District', password=os.environ['REAL_ADMIN_PASSWORD']); c.commit()" 2>/dev/null || printf '  (admin already exists: use the password it was made with)\n'
	@printf 'Starting API (fake model, rate limit 60/min)...\n'
	bash -c 'cd api && AUTH_MODE=local QA_ENABLED=true LLM_MODE=fake \
	  RATE_LIMIT_PER_MINUTE=60 CORS_ORIGINS=http://localhost:5175 \
	  uv run uvicorn app.main:app --port 8001 >> /tmp/e2e-api.log 2>&1 & echo $$! > /tmp/e2e-api.pid'
	sleep 3
	@printf 'Running Playwright real-mode tests...\n'
	cd web && REAL_ADMIN_EMAIL=real.admin@example.org \
	  REAL_ADMIN_PASSWORD="$(REAL_ADMIN_PASSWORD)" npm run e2e:real; \
	  STATUS=$$?; kill $$(cat /tmp/e2e-api.pid) 2>/dev/null || true; exit $$STATUS

# ---- Eval against real models (spends money) ----------------------------
# Sign in first: aws sso login --profile sor-dev
# Each run prints a cost estimate and stops at $50.

# 15 representative questions: 10 core/myth/edge cases + 5 planning/story cases.
# Models: Sonnet 4.5 (generation), Haiku 4.5 (claim check) in us-east-1.
# Haiku 5.5 shows ACTIVE in bedrock-check but AccessDeniedException on converse: OPEN_QUESTIONS 15 not resolved.
# Cost estimate ~$0.07; hard stop at $5.
LIVE_CHECK_IDS := q01,q02,q07,q08,q09,m01,m04,n01,o01,p01,l01,l03,l05,s01,e01
BEDROCK_GEN_ID  := us.anthropic.claude-sonnet-4-5-20250929-v1:0
BEDROCK_CHK_ID  := us.anthropic.claude-haiku-4-5-20251001-v1:0
live-check:
	@aws sts get-caller-identity --profile sor-dev --no-cli-pager >/dev/null 2>&1 || \
	  { printf '\n  AWS credentials not found.\n  Run: aws sso login --profile sor-dev\n\n'; exit 1; }
	cd api && AWS_PROFILE=sor-dev SOR_ALLOW_LIVE_MODEL_CALLS=1 \
	  MODEL_SET=hub_target BEDROCK_REGION=us-east-1 \
	  BEDROCK_GENERATION_MODEL_ID=$(BEDROCK_GEN_ID) \
	  BEDROCK_CLAIM_CHECK_MODEL_ID=$(BEDROCK_CHK_ID) \
	  uv run python ../evals/run.py --mode live --live --profile sor-dev \
	  --ids $(LIVE_CHECK_IDS) --max-cost 5

# Full eval set. Results in evals/reports/ (gitignored). Hard stop at $50.
live-eval:
	@aws sts get-caller-identity --profile sor-dev --no-cli-pager >/dev/null 2>&1 || \
	  { printf '\n  AWS credentials not found.\n  Run: aws sso login --profile sor-dev\n\n'; exit 1; }
	cd api && AWS_PROFILE=sor-dev SOR_ALLOW_LIVE_MODEL_CALLS=1 \
	  MODEL_SET=hub_target BEDROCK_REGION=us-east-1 \
	  BEDROCK_GENERATION_MODEL_ID=$(BEDROCK_GEN_ID) \
	  BEDROCK_CLAIM_CHECK_MODEL_ID=$(BEDROCK_CHK_ID) \
	  uv run python ../evals/run.py --mode live --live --profile sor-dev --max-cost 50

# ---- AWS / Bedrock -------------------------------------------------------
# Is the Hub's Claude access working? Read-only and free. Sign in first: aws sso login --profile sor-dev
# Add the tiny test calls with:  make bedrock-invoke   (needs SOR_ALLOW_LIVE_MODEL_CALLS=1; a few cents)
# (`make bedrock-check --invoke` does not work: make would read --invoke as its own option.)
bedrock-check:
	cd api && uv run python -m app.bedrock_check $(ARGS)

bedrock-invoke:
	cd api && uv run python -m app.bedrock_check --invoke

# ---- Run Reading Helper on your computer --------------------------------
# make start           real models (Hub-approved Claude, us-east-1). Needs: aws sso login --profile sor-dev
# make start-practice  stand-in model, no AWS calls (for trying things out and testing)
# make stop            stops the website, the API and the database
# Everything runs in the background; logs and process ids are in .run/ (website: http://localhost:5173).
# Haiku 5.5 shows ACTIVE in bedrock-check but raises AccessDeniedException; keep 4.5 (OPEN_QUESTIONS 15).
CLAIM_CHECK_MODEL ?= us.anthropic.claude-haiku-4-5-20251001-v1:0
DAILY_MODEL_CALL_CAP ?= 200
RUN_DIR := .run

start:
	@aws sts get-caller-identity --profile sor-dev --no-cli-pager >/dev/null 2>&1 || \
	  { printf '\n  AWS credentials not found.\n  Run: aws sso login --profile sor-dev\n\n'; exit 1; }
	@$(MAKE) _launch LLM=bedrock

start-practice:
	@$(MAKE) _launch LLM=fake

stop:
	-pkill -f "uvicorn app.main:app --port 8001"
	-pkill -f "vite.*5173"
	-docker compose stop db
	@printf '  Reading Helper stopped.\n'

_launch:
	mkdir -p $(RUN_DIR)
	docker compose up -d db
	cd api && uv run alembic upgrade head
	@echo "Starting the API..."
	bash -c 'cd api && AWS_PROFILE=sor-dev AUTH_MODE=local QA_ENABLED=true MODEL_SET=hub_target \
	  LLM_MODE=$(LLM) CORS_ORIGINS=http://localhost:5173 DAILY_MODEL_CALL_CAP=200 \
	  BEDROCK_GENERATION_MODEL_ID=us.anthropic.claude-sonnet-4-5-20250929-v1:0 \
	  BEDROCK_CLAIM_CHECK_MODEL_ID=$(CLAIM_CHECK_MODEL) BEDROCK_REGION=us-east-1 \
	  uv run uvicorn app.main:app --port 8001 >> ../$(RUN_DIR)/api.log 2>&1 &'
	sleep 4
	@echo "Starting the website..."
	bash -c 'cd web && VITE_API_MODE=real VITE_API_URL=http://localhost:8001 \
	  npm run dev -- --port 5173 --strictPort >> ../$(RUN_DIR)/web.log 2>&1 &'
	sleep 2
	@printf '\n  Reading Helper is running: http://localhost:5173\n'
	@-curl -sf http://localhost:8001/health 2>/dev/null \
	  | python3 -c "import sys,json; d=json.load(sys.stdin); p=d['library']['passages']; g=(d['models']['generation'] or 'not configured').split('.')[-1][:40]; cap=$(DAILY_MODEL_CALL_CAP); spend=round(cap*0.014,0); print(f'  Library: {p} passages  |  Model: {g}  |  Cap: {cap} calls/day (~\$${spend:.0f}/day max)')" 2>/dev/null \
	  || printf '  Tip: run  aws sso login --profile sor-dev  if the API did not start.\n'
	@printf '  Logs: $(RUN_DIR)/api.log  $(RUN_DIR)/web.log\n  To stop: make stop\n\n'

# ---- Research library ---------------------------------------------------
# Approved, retrievable sources + passages + embeddings -> data/local/library.sql
# (gitignored; licensed text, repo is public: never commit).
# Import needs: docker compose up -d db && make migrate
library-export:
	scripts/library.sh export

library-import:
	scripts/library.sh import
