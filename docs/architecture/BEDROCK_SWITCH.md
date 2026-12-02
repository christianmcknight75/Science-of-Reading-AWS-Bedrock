# Switching to the Hub's Claude models (Sonnet 4.5, Haiku 5.5, Haiku 4.5; us-east-1)

Do this only after the Hub confirms access (`docs/OPEN_QUESTIONS.md` #15). Until then the app runs with
`LLM_MODE=fake` (local stand-in, no AWS calls) or with the models in `config/models.yaml` (`MODEL_SET=current`).

Nothing in the code needs to change. Model ids are read from environment variables, so no id is guessed or hard-coded.

## The three models (Hub storefront, checked 2026-11-30, region us-east-1)
| Job | Model | Base model id | Env variable for the id we call |
|---|---|---|---|
| Writes answers, lesson plans, stories | Claude Sonnet 4.5 | `anthropic.claude-sonnet-4-5-20250929-v1:0` | `BEDROCK_GENERATION_MODEL_ID` |
| Claim check (is each claim supported?) | Claude Haiku 5.5 | `anthropic.claude-haiku-5-5` | `BEDROCK_CLAIM_CHECK_MODEL_ID` |
| Backup claim check | Claude Haiku 4.5 | `anthropic.claude-haiku-4-5-20251001-v1:0` | `BEDROCK_BACKUP_CHECK_MODEL_ID` |

Claude Sonnet 5.5 shows "Not available" on the storefront, so it is not used.
The id we call may be an **inference profile** id (for example with a `us.` prefix) rather than the base model id.
Do not guess it: `make bedrock-check` prints the ones that exist.

## Step by step (plain language)
1. **Sign in.** `aws sso login --profile sor-dev`. A browser opens; choose the account `USM-SOR-ADA-32` and the
   `msaih_IsbUsersPS` role. This gives your laptop a temporary pass. It is never saved in the repo.
2. **Look, don't touch (free).** `make bedrock-check`. It prints the account and role (never keys), then lists, for
   us-east-1 and us-east-2, which of the three models have inference profiles and what their status is.
   It makes no model call. Copy the profile ids it shows into the variables above.
3. **Tiny test call (a few cents).** `SOR_ALLOW_LIVE_MODEL_CALLS=1 make bedrock-invoke`
   (same as `make bedrock-check ARGS=--invoke`). One call per model, 20 tokens, prompt "Reply OK".
   It prints the model, time, and token counts. If a call is denied, the message says whether it points to
   an organization policy (SCP), the permissions boundary, missing model access, or the region.
   (`make bedrock-check --invoke` does not work: `make` reads `--invoke` as its own option.)
4. **Confirm nothing else changed (free).** `make eval`, and `cd api && LLM_MODE=fake uv run python ../evals/run.py --mode fake`.
5. **Live eval, only after a cost estimate is approved.** `cd api && SOR_ALLOW_LIVE_MODEL_CALLS=1 uv run python ../evals/run.py --mode live --live`
   with `MODEL_SET=hub_target` and the variables below set. It must show: fabricated citations 0, quote match 100%,
   the hard no-research questions (`category: no_research_hard`) refused, p95 latency under 8 seconds.
6. **Re-run the `min_similarity` calibration** (`evals/run.py --mode calibrate`) and record the numbers in `docs/decisions/DECISIONS.md`.

## What to set (App Runner environment, or your shell when testing)
| Variable | Value |
|---|---|
| `MODEL_SET` | `hub_target` (anything else, or unset, keeps today's models) |
| `BEDROCK_GENERATION_MODEL_ID` | id from `make bedrock-check` for Sonnet 4.5 |
| `BEDROCK_CLAIM_CHECK_MODEL_ID` | id for Haiku 5.5 |
| `BEDROCK_BACKUP_CHECK_MODEL_ID` | id for Haiku 4.5 (needed only if the backup is switched on) |
| `BEDROCK_REGION` | default `us-east-1` |
| `BEDROCK_USE_BACKUP_CHECK` | unset/`false`. `true` makes the claim check use Haiku 4.5 (also `use_backup_claim_check` in `config/models.yaml`) |
| `DAILY_MODEL_CALL_CAP` | default `500` model requests per UTC day |
| `LLM_MODE` | unset or `bedrock` (never `fake` in a deployed stack; the API refuses it with Cognito) |
| `QA_ENABLED` | `true` only when Viktoriia approves live calls (the kill switch is off by default) |
| `PROMPT_CACHING` | leave unset (off). See below |

If `MODEL_SET=hub_target` and an id variable is missing, the API stops with a message naming the variable. It never falls back silently.

## Safety rails built into the code
- **Backup model:** used only when the config or `BEDROCK_USE_BACKUP_CHECK` says so. A failure never switches models by itself.
  Every claim check that uses the backup writes a `model switch` warning to the log.
- **Retries:** throttling and "service unavailable" are retried up to 3 times with growing, randomized waits. Timeouts are
  5 s to connect and 30 s per request. AccessDenied is never retried and says what to check.
- **Logging:** each call logs the model id, token counts and time. Never the question, the passages or the answer.
- **Daily cap:** after `DAILY_MODEL_CALL_CAP` requests in a UTC day (retries count), Q&A answers 503 with
  "Reading Helper has reached its limit for today. Please try again tomorrow." The counter lives in the API process.
  One App Runner instance serves the pilot; if it is scaled out the real limit is the cap times the number of instances.
- **Small-model output:** the claim-check tool schema is strict (`additionalProperties: false`, fixed verdict words)
  and the prompt asks for exactly one entry per claim. A missing or garbled verdict removes the claim (it fails closed).

## Prompt caching (optional, off by default)
`PROMPT_CACHING=true` (or `prompt_caching: true` in `config/models.yaml`) adds a Bedrock `cachePoint` after the fixed system prompt.
It saves cost only if the model supports caching and the cached text is long enough. Test it with the live eval before leaving it on.

## Going back
Unset `MODEL_SET` (or set it to `current`) and redeploy. The previous models in `config/models.yaml` are used again.
