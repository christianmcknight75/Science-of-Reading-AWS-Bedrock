## Polish log (2026-12-02)

**Branch:** `polish/production-feel` (from `main` after merging fix/make-demo + overnight-2026-12-01)

| # | Task | Status | Commit | Notes |
|---|---|---|---|---|
| 1 | Finish open branch work (start/stop, disclaimer, library date, Polly voice, admin profile) | Done | f909363 | All subtasks A-C completed in prior commit |
| 2 | Answers feel fast (SSE streaming, live progress stages, LoadingState) | Done | pending | `/api/ask-stream` SSE, 4 stages, `LoadingState` with spinner |
| 3 | Errors a teacher can understand | Done | pending | OfflineBanner, friendly 503/429/credential messages, stream timeout |
| 7 | Health: DB, library count, model settings (no AWS calls) | Done | pending | `/health` returns passages count + model IDs |
| 4 | Visual and interaction polish | In progress | — | — |
| 5 | Answer page quality | Not started | — | — |
| 6 | Lesson plan polish | Not started | — | — |
| 8 | Content wording sweep | Not started | — | — |
| 9 | Live checks with real models | Needs Viktoriia | — | Needs `aws sso login --profile sor-dev` |
| 9b | Best models available | Needs Viktoriia | — | Same: needs AWS |
| 9c | Spending alarm | Needs Viktoriia | — | Steps below |
| 9d | Real web address (CDK) | In progress | — | `cdk synth` target; deploy steps for Viktoriia |
| 10 | Docs update | Not started | — | — |
| 11 | Pull request | Not started | — | — |

### Needs Viktoriia
- **Task 9** — Run `aws sso login --profile sor-dev`, then `make live-check` (15 questions, ~$2-5)
- **Task 9b** — After logging in, `make bedrock-check` to list available models, then `make live-check` with alternate models
- **Task 9c** — Spending alarm steps (see below)
- **Task 9d** — After `cdk synth` passes: run `cdk deploy` with the steps listed in `infra/README.md`

#### Task 9c: Spending alarm (exact steps for Viktoriia)
1. Go to AWS Console → Budgets (search "Budgets" in the top bar)
2. Click "Create budget" → "Use a template" → "Zero spend budget" or "Monthly cost budget"
3. Choose "Monthly cost budget", click Next
4. Set budget amount: **$100** for the first alert, repeat for $250 and $500
5. Under "Alert thresholds", add alerts at 100% of budgeted amount
6. Email: `viktoriia.lavrentiv@usm.edu`
7. Repeat for $250 and $500 budgets
8. Alternative (one command): `aws budgets create-budget --account-id <ACCOUNT_ID> --budget '{"BudgetName":"sor-100","BudgetLimit":{"Amount":"100","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":100},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"viktoriia.lavrentiv@usm.edu"}]}]'`

---

## Overnight log (2026-12-01)

**Branch:** `viktoriia/overnight-2026-12-01` (stacked on `viktoriia/bedrock-hub`, PR #10)

| # | Task | Status | Commit | Notes |
|---|---|---|---|---|
| 1 | Check last night's work | Done | 8f3aaeb | .gitleaksignore: one fingerprint, no servers |
| 2 | Demo in one command | Done | 8f3aaeb | make demo/demo-fake/demo-stop/demo-seed; docs/DEMO.md |
| 3 | Fake-model eval no-research gate | Done | 8f3aaeb | Fixed: no_research_hard → model_must_refuse in run_pipeline |
| 4 | OPEN_QUESTIONS #33 norms gate | Done | 8f3aaeb | NORMS_GATE_ENABLED flag + norms.py + 15 tests + 5 eval Qs |
| 5 | Quote-only retry | Done | 8f3aaeb | Retry with strict-quotes system prompt; 3 tests |
| 6 | English-learner retrieval fix | Done | 8f3aaeb | EL FTS synonym expansion; 4 eval Qs |
| 7 | Eval set for new sources | Done | — | 15 Qs: writing, dyslexia, decodable, phonics RCTs, PLC |
| 8 | Teacher template heading mapping | Done | — | template_mapper.py + pick_base + map_headings; 24+2 tests |
| 9 | Daily model-call cap in DB | Done | — | daily_cap.py + migration 0021; cap_fn in BedrockLLM; guard uses DB |
| 10 | Real-mode e2e rate-limit setup | Done | — | make e2e-real target; RATE_LIMIT=60 automatic; playwright comment updated |
| 11 | Accessibility and polish | Done | — | 209 axe passed (0 serious/critical); web build clean |
| 12 | Content notes for SME | Done | — | OPEN_QUESTIONS #46: grapheme_scope missing ea/er/ir/ur; behaviors.yaml attention entries; grade_topics mismatch |
| 13 | Docs and handover | Done | 424bf6d | README (3 run modes), API_CONTRACT, DECISIONS, OPEN_QUESTIONS, TEAM_UPDATE_2026-12-01; fixed 21 pre-existing lint errors |
| 14 | Pull request | Done | — | PR #11 (draft) into viktoriia/bedrock-hub |

### Needs Viktoriia
- **OPEN_QUESTIONS #15** — Confirm Haiku 5.5 not enabled in us-east-1, or ask Hub to enable it; also confirm Sonnet 4.5 foundation-model retirement date
- **OPEN_QUESTIONS #3** — Mississippi K–3 ELA standards file still needed
- **Kritika (OQ #46)** — Review phonics gaps in `grapheme_scope.json` / `grade_topics.yaml` / `behaviors.yaml` before decodable text goes live
- **Kritika (eval questions)** — 19 questions marked `source: claude-draft` need SME pass
- **Aidan** — Tell Aidan about quote-only and government-works decisions (OQ #9, #10): src_0083, 0084, 0096, plus rel_se_plc_foundational_k3, put_reading_first_k3, nsw_cese_effective_reading_2017

---

# Next task (resume point)

**Part A (backend) of the 2026-11-29 brief is finished** on `viktoriia/lesson-planner`: classes (+ support-count rule), grades config, settings, set-up progress, your activity, school templates, check-mine, class activities, reading behaviors, My learning, five new sources. See DECISIONS 2026-11-29 and docs/API_CONTRACT.md (last section).

**Part B (frontend)** is on `viktoriia/sky-redesign` (worktree `sor-frontend/`): build from the teammate wireframes in `sor-frontend/docs/design/teammate/`. Order: merge the backend branch in, types + mock + real client, tokens/Wren colour, shell + sidebar (one "My learning" item), sign-in/request access/onboarding, home, answer, plan, activity + class board, behaviors, My classes, My learning tabs, Your activity, then screenshots, axe, e2e, DESIGN_RULES.

Sources (2026-11-30): all waiting sources were approved. `process` and `embed` (run from the repo root, or with `SOR_PDF_DIR` set, because the PDF folder is relative to where you run it) added src_0083 (23 passages), src_0084 (22), src_0124 (55), src_0138 (2), src_0139 (109), src_0140 (72). Approved but with no passages yet: src_0096 (download blocked, HTTP 403: save the PDF as `data/local/pdfs/src_0096.pdf`), src_0121 and src_0130 (no PDF link: save the PDFs), src_0136 and src_0137 (Wiley, OPEN_QUESTIONS 41). Tell Aidan about the source decisions (DECISIONS 2026-11-29).

Rules: fake model only (`LLM_MODE=fake`), no AWS calls, never merge to main, no force-push, no AI attribution in commits or PR text. Leave `viktoriia/source-search` alone.


## Frontend status (2026-11-29)
Part B screens are built in mock and real mode: sign-in, request access, set-up, home picker, answer extras, lesson plans hub (school template, Check what I wrote), class activities, class board (setup, teacher view, board), reading behaviors, My classes, My learning (3 URLs), Your activity. Also built: "Say this" cards (timed steps, with Hear it) and a sections jump list on the plan page. Real-mode Playwright (`npm run e2e:real`) is rewritten for the redesigned screens: 8 tests, all passing. To run it: a local API with `AUTH_MODE=local QA_ENABLED=true LLM_MODE=fake CORS_ORIGINS=http://localhost:5175`, on a throwaway database copy, an admin made with `python -m app.users create-admin`, and `REAL_ADMIN_PASSWORD` set; restart the API between runs (request-access is rate-limited). Not built: drafting into a teacher's own template (OPEN_QUESTIONS 40), "Browse standards" (no standards file).
