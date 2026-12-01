# Reading Helper (SoR Assistant)

A research-grounded assistant that helps K–3 teachers turn science-of-reading training into classroom practice.
Built by Team ADA with the USM AI Innovation Hub for the Mississippi Department of Education. Proof of concept.

Advisory only. Teachers are the only users; no student data is stored.

## Run locally

### Fake-model mode (no AWS credentials needed)
```
make dev    # Postgres + API (http://localhost:8000/health, LLM_MODE=fake) + web (http://localhost:5173)
make test
make lint
```
Everything the fake model writes is labelled "[Fake model]". The Q&A kill switch (`QA_ENABLED`) is off by default.

### Research library (share approvals and passages with teammates)
Source approvals, passages and embeddings live only in each person's local database. To copy them:
```
make library-export   # on the machine that has the library -> data/local/library.sql
make library-import   # on a teammate's machine (needs: docker compose up -d db && make migrate)
```
Send the file to teammates directly (not by email to outside parties, and never through git). It is
licensed source text and **`data/local/` is gitignored on purpose: this repo is public, so never commit it**.
Only approved, retrievable sources are exported; sources held for `permission`, rejected ones and
candidates are left out. Import is safe to re-run (it updates existing rows) and records
`library-import` in the source audit log. Set `LIBRARY_DB=<name>` to target another database.

### Demo (showcase mode)
```
# Real models (AWS SSO required):
aws sso login --profile sor-dev
DEMO_PASSWORD=<12+ char password> make demo        # starts db + API + web + loads demo data
make demo-stop                                      # stops all three

# Fake model (no AWS needed — for local testing):
DEMO_PASSWORD=<12+ char password> make demo-fake   # same, LLM_MODE=fake, skips AWS check
```
Sign in with `demo@reading-helper.test` / the password you set. See `docs/DEMO.md` for the full 5-minute showcase script.

### Knowledge layer (ingest, approve, embed)
```
docker compose up -d db && make migrate && make seed                   # tables, myths
cd ingest
uv run sor-ingest curated --dry-run; uv run sor-ingest curated        # curated source list -> review queue
# review and approve at http://localhost:5173/#/admin (after make dev), then:
uv run sor-ingest process --embedder local                             # parse approved sources (downloads PDFs)
uv run sor-ingest embed --embedder local                               # local BGE embeddings, no AWS
cd ../api && uv run python -m app.myth_links load                      # draft myth links (never shown to teachers)
```
Run ingest from the repo root (not from `ingest/`): the PDF folder is relative to the working directory.

### Manual API start (fake model)
```
cd api && AUTH_MODE=local QA_ENABLED=true LLM_MODE=fake CORS_ORIGINS=http://localhost:5173 \
  uv run uvicorn app.main:app --port 8000
uv run python -m app.users create-admin --email you@example.org --name "You" --district "Local"   # first admin
```
Endpoints: `docs/API_CONTRACT.md`. Retrieval calibration: `cd api && uv run python ../evals/run.py --mode calibrate`.
To switch on real Claude models (Bedrock), follow `docs/BEDROCK_SWITCH.md`.

## Layout
`web/` React app · `api/` FastAPI · `ingest/` source search and ingestion · `infra/` AWS CDK (Python, later) · `evals/` · `docs/`
