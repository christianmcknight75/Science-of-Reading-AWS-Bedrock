# Reading Helper

A research-grounded professional-learning assistant that helps K–3 teachers turn science-of-reading PD into classroom practice. Built by Team ADA with the USM AI Innovation Hub for the Mississippi Department of Education.

Advisory only. Teachers are the only users; no student data is stored. Proof of concept.

**Live site:** https://d12rxn8059bnnt.cloudfront.net (sign-in is invite-only; see `docs/NEXT_TASK.md` for current status)

---

## Quick start

```sh
make start-practice   # stand-in model — no AWS, no cost → http://localhost:5173
make start            # real Claude models (needs: aws sso login --profile sor-dev)
make stop
```

See `make help` for the full list of targets.

---

## Repo layout

| Folder | What it contains |
|---|---|
| `web/` | React + Vite + TypeScript frontend |
| `api/` | Python 3.12 FastAPI backend (streaming, citations, verifier) |
| `ingest/` | Source search, approval, parsing and embedding pipeline |
| `infra/` | AWS CDK (Python), us-east-1: RDS Postgres, ECS Fargate + internal ALB, S3 + CloudFront, Cognito |
| `evals/` | Eval harness and question set |
| `config/` | Model IDs, phonics scope, lesson templates |
| `scripts/` | Library export/import helper |
| `docs/` | [All documentation](docs/README.md) |

---

## Run locally

### No AWS needed (stand-in model)

```sh
make start-practice   # Postgres + API + web → http://localhost:5173
make test             # API tests + web build
make lint             # ruff, mypy, eslint, tsc
make e2e              # Playwright + axe accessibility
```

### With real Claude models

```sh
aws sso login --profile sor-dev
make start
```

### First-time setup

```sh
docker compose up -d db
make migrate          # run Alembic migrations
make seed             # seed myths
# create an admin account:
cd api && uv run python -m app.users create-admin \
  --email you@example.org --name "You" --district "Local"
```

### Research library (share with teammates)

```sh
make library-export   # → data/local/library.sql  (gitignored: licensed text)
make library-import   # on a teammate's machine
```

### Source ingestion

```sh
cd ingest
uv run sor-ingest curated --dry-run   # preview curated list
uv run sor-ingest curated             # add to review queue
# approve sources in Admin → http://localhost:5173
uv run sor-ingest process --embedder local
uv run sor-ingest embed --embedder local
```

Run ingest from the repo root (the PDF folder is relative to the working directory).

---

## Deploy to AWS

See [`infra/README.md`](infra/README.md) and [`docs/guides/RUNBOOK.md`](docs/guides/RUNBOOK.md) *(written in Phase 5)*.

```sh
cd infra && cdk synth && cdk diff   # preview — never deploy without reading the diff + cost estimate
```

---

## Docs

- [docs/README.md](docs/README.md) — index of all documentation
- [docs/decisions/DECISIONS.md](docs/decisions/DECISIONS.md) — every significant decision
- [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md) — open questions
- [docs/architecture/API_CONTRACT.md](docs/architecture/API_CONTRACT.md) — endpoint reference
- [CONTRIBUTING.md](CONTRIBUTING.md) — branch, PR, CI guide
