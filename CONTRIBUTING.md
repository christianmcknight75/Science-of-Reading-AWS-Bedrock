# Contributing to Reading Helper

## Branches

- `main` is always deployable. All work goes on a feature branch.
- Branch names: `feature/<thing>`, `fix/<thing>`, `infra/<thing>`, `content/<thing>`.
- One PR per logical change. Keep PRs small.

## Making a change

```sh
git checkout main && git pull
git checkout -b feature/my-change
# ... work ...
make test        # API tests + web build
make lint        # ruff, mypy, eslint, tsc
make e2e         # Playwright + axe (accessibility)
git push -u origin feature/my-change
gh pr create
```

## CI checks (must all pass before merge)

| Check | What it runs |
|---|---|
| `secrets` | gitleaks: no credentials in diff |
| `python` | ruff, mypy, pytest (482 tests) |
| `web` | eslint, tsc, Prettier, Vite build |
| `e2e` | Playwright + axe (0 serious/critical violations) |

Never merge red. Never skip hooks (`--no-verify`).

## ADRs

Every significant architecture decision gets a short ADR in `docs/decisions/adr/`. Copy the template from any existing ADR. Title: `NNNN-short-name.md`.

## Secrets

No keys, passwords, or `.env` files in git. The repo is public. Use AWS Secrets Manager for all production secrets.

## Sources

A research source enters the corpus only after the license checklist in `docs/reference/` is approved. No web scraping. See `docs/decisions/DECISIONS.md` and `docs/PROJECT_RULES.md` for the full rules.
