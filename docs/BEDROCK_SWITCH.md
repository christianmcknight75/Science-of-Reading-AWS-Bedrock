# Switching to the Hub's Claude models (Sonnet 5.5 and Haiku 5.5)

Do this only after the Hub confirms access (`docs/OPEN_QUESTIONS.md` #15). Until then the app runs with
`LLM_MODE=fake` (local stand-in, no AWS calls) or with the models in `config/models.yaml`.

Nothing in the code needs to change. The new models are read from environment variables, so no id is guessed or hard-coded.

## What to get from the Hub
1. The **inference-profile id** (or model id) for **Claude Sonnet 5.5**. It is used for answers, lesson plans and stories.
2. The same for **Claude Haiku 5.5**. It is used for the claim check.
3. The **region** the Hub enables (our default is `us-east-2`).
4. Confirmation that the org policy that blocks `bedrock:InvokeModel` (OPEN_QUESTIONS #15) has been lifted for both.

## What to set (App Runner environment, or your shell when testing)
| Variable | Value |
|---|---|
| `MODEL_SET` | `hub_target` (anything else, or unset, keeps today's models) |
| `BEDROCK_SONNET_55_PROFILE_ID` | the Sonnet 5.5 profile id from the Hub |
| `BEDROCK_HAIKU_55_PROFILE_ID` | the Haiku 5.5 profile id from the Hub |
| `BEDROCK_REGION` | only if it is not `us-east-2` |
| `LLM_MODE` | unset or `bedrock` (never `fake` in a deployed stack; the API refuses it with Cognito) |
| `QA_ENABLED` | `true` only when Viktoriia approves live calls (the kill switch is off by default) |
| `PROMPT_CACHING` | leave unset (off). See below |

If `MODEL_SET=hub_target` and an id variable is missing, the API stops with a message naming the variable. It never falls back silently.

## Check it in this order
1. One tiny test call per model, with Viktoriia's OK (a few cents at most).
2. `make eval` (free, no model) and `uv run python ../evals/run.py --mode fake` to confirm nothing else changed.
3. The live eval (`--mode live --live` with `SOR_ALLOW_LIVE_MODEL_CALLS=1`) only after a cost estimate is approved.
   It must show: fabricated citations 0, quote match 100%, the "hard" no-research questions (`category: no_research_hard`)
   refused, p95 latency under 8 seconds.
4. Then re-run the `min_similarity` calibration (`evals/run.py --mode calibrate`) and record the numbers in `docs/DECISIONS.md`.

## Prompt caching (optional, off by default)
`PROMPT_CACHING=true` (or `prompt_caching: true` in `config/models.yaml`) adds a Bedrock `cachePoint` after the fixed system prompt.
It saves cost only if the model supports caching and the cached text is long enough. Test it with the live eval before leaving it on.

## Going back
Unset `MODEL_SET` (or set it to `current`) and redeploy. The previous models in `config/models.yaml` are used again.
