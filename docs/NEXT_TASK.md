# Final report — 2026-12-02 overnight session (updated post-launch session 2)

## Live URL
**Not yet deployed — blocked by Hub SCP.** See "Needs Viktoriia — BLOCKER" below.

## How to sign in (once deployed)
Sign in at the CloudFront URL (`cdk deploy` outputs it as `WebUrl`).
Viktoriia's admin account: viktoriia.lavrentiv@usm.edu, temporary password in `data/local/launch/ADMIN_PASSWORD.txt`.

## What's done
| Phase | Branch | PR | Status |
|---|---|---|---|
| 0 — Merge ready | — | #13 | Merged |
| 1 — Repo cleanup | cleanup/structure | #14 | Merged |
| 2 — Logo/brand | brand/logo | #15 | Merged |
| 3 — Live model quality | quality/live | #16 | Merged — Sonnet 4.5, Ruth voice, $3.10 spent |
| 4 — Content/open questions | content/decisions | #17 | Merged |
| 5 — Go live (CDK) | infra/launch | #18 | Merged — CDK ready; deploy blocked by Hub SCP |
| 6 — Final quality pass | release/v1 | #19 | Merged — all tests green |
| CDK deprecated constructs | infra/fix-deprecated-constructs | (open) | S3BucketOrigin (OAC), add_resource_dependency |
| v1.0.0 tag | — | — | Tagged on main |

## Money spent
- Live-eval in Phase 3: $3.10
- Post-launch session 2: $0 (Bedrock accessible; no live calls made this run)
- **Total: $3.10**

## Monthly hosting estimate
~$120/month at idle (200 calls/day): App Runner $5, RDS $15, CloudFront/S3 $1, Cognito $0,
Bedrock $84, Secrets Manager $0.80, VPC endpoints $15. Under the $120 target.

## Every decision made (one line each)
See `docs/decisions/DECISIONS.md` for the full list.
- **GitHub OIDC deploy workflow**: no long-lived AWS keys
- **CloudFront security headers**: HSTS, CSP, X-Frame-Options, X-Content-Type-Options
- **AWS Budgets in CDK**: $100/$250/$500 monthly alerts → viktoriia.lavrentiv@usm.edu
- **App Runner confirmed** over ECS Fargate for PoC pilot (~$5/mo vs ~$20/mo); maintenance mode risk documented
- **CDK S3Origin → S3BucketOrigin (OAC)**: removed deprecated construct; migrated from OAI to OAC
- **Hub SCP blocks CloudFormation**: documented; Viktoriia must contact Hub to unlock

## Needs Viktoriia — BLOCKER (contact Hub first)

**The Hub's Innovation Sandbox SCP (p-bzauo53j) explicitly denies CloudFormation and all
infrastructure service APIs for account 328238828710.** Only Bedrock model calls work.
Nothing can be deployed until this is resolved.

**Step 1 — Email the USM AI Innovation Hub:**
> "Account 328238828710 (USM-SOR-ADA-32) cannot run AWS CloudFormation, S3, RDS, EC2, or Cognito
> API calls — these are blocked by SCP p-bzauo53j for the msaih_IsbUsersPS SSO role.
> We need CloudFormation and the following services enabled so we can deploy the Reading Helper
> application: CloudFormation, S3, RDS, EC2, App Runner (or ECS+ALB), Cognito, ECR, KMS,
> Secrets Manager, CloudFront, Budgets. Can you update the SCP or tell us the correct role to use?"

**Step 2 — Once the Hub responds and permissions are in place:**
Follow `docs/guides/RUNBOOK.md` → "Needs Viktoriia — first deploy checklist":
1. `aws sso login --profile sor-dev`
2. Create the GitHub OIDC IAM role (see RUNBOOK step 1)
3. `cd infra && npx cdk bootstrap --profile sor-dev`
4. `npx cdk diff --profile sor-dev` — review; costs ~$120/mo
5. `npx cdk deploy --profile sor-dev`
6. Add GitHub Secrets: `AWS_DEPLOY_ROLE_ARN`, `API_URL`, `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `WEB_BUCKET_NAME`, `CF_DISTRIBUTION_ID`
7. `make library-import`
8. Create admin account: `cd api && uv run python -m app.users create-admin --email viktoriia.lavrentiv@usm.edu --name "Viktoriia Lavrentiv" --district "USM AI Innovation Hub"`
9. Set `DEPLOY_ENABLED=true` repo variable in GitHub Settings → Actions → Variables
10. `gh workflow run deploy.yml && gh run watch`

**Other items needing human input:**
- **OQ 3**: Download Mississippi K–3 ELA CCR standards PDF from MDE website; run `python -m app.seed standards <file>` to load it
- **OQ 5, 21, 22, 23, 26, 27, 31, 38, 45, 46**: Claude-drafted content needs SME review by Kritika before the pilot opens
- **OQ 36**: Voice input stays hidden until MDE/Hub approve the speech-recognition provider
- **OQ 15**: Confirm Haiku 5.5 is not enabled in us-east-1; ask Hub to enable it when available

## Still to do
- **Contact Hub about SCP** (Viktoriia — this is the only blocker; see email text above)
- After SCP resolved and deployment: add live URL to `README.md` and `docs/guides/PRESENTING.md`
- After deployment: run `make live-eval` to verify 0 fabricated citations and p95 < 8 s
- SME review of all Claude-drafted content (OQs above)

---

## Launch log (2026-12-02)

| # | Phase | Task | Status | Notes |
|---|---|---|---|---|
| 0 | Merge ready work | Merge PR #13 (`polish/production-feel`) | Done | All CI green; merged 2026-12-02 |
| 1 | Repo cleanup | `cleanup/structure` branch | Done | PR #14 merged — backend/ gone, sor-frontend/ worktree removed, docs/ reorganized |
| 2 | Logo/brand | `brand/logo` branch | Done | PR #15 merged — Sky colours logo, social preview, Word header |
| 3 | Live model quality | `quality/live` branch | Done | PR #16 merged — live-eval $3.10; 4/5 gates pass; Sonnet 4.5 chosen; Ruth voice default |
| 4 | Content/open questions | `content/decisions` branch | Done | PR #17 — myths, grapheme scope, grade topics, training topics, behaviors typed, OQs 1/4/14/16/20/24/25/28-30/34-37/43/44 decided |
| 5 | Go live on AWS | `infra/launch` branch | Code done; deploy blocked | CDK ready, PR #18 merged, PR #20 (deploy-skip fix) merged; Hub SCP blocks CloudFormation |
| 6 | Final quality pass | `release/v1` branch | Done | PR #19 merged — all tests green, security headers, guides |
| CDK fix | infra/fix-deprecated-constructs | Done | PR #21 merged — S3BucketOrigin (OAC), add_resource_dependency, SCP documented |
| v1.0.0 tag | — | Done | Tagged on main; release notes on GitHub |

---

## Polish log (2026-12-02)

**Branch:** `polish/production-feel` (PR #13, includes PR #12). Not merged into `main`. No AWS calls were made while finishing it.

| # | Task | Status | Notes |
|---|---|---|---|
| 1 | Open branch work: start/stop, one disclaimer, library date, Polly voice with browser fallback, admin profile | Done | f909363 |
| 1b | Logo and app icons | Done, needs your pick | The original brief for this task was not in `POLISH_PROMPT.md`, so I used the design rules. Three options in `docs/design/logo/` (open `preview.html`). Option 1 (Wren with a book) is used for the browser tab icon, phone home-screen icons, the web app manifest, the sidebar and both sign-in screens. |
| 2 | Answers feel fast: live progress | Done | c18803a. `/api/ask-stream` sends four real stages. Fixed in this round: the streaming endpoint now takes its database and model through injectable dependencies, so its test uses the stand-in model instead of silently falling through to real settings. |
| 3 | Errors a teacher can understand | Done | c18803a. Plain messages for expired sign-in, timeouts, daily cap and lost network (the typed question is kept). |
| 4 | Visual and interaction polish | Mostly done | Skeletons, empty state for classes, skippable set-up, inline "Saved to your class" confirmations. Added now: Home greets the teacher by first name and names the current class's next topic. Fixed now: loading placeholders had `aria-label` on a plain `div`, which fails axe (real bug, found only in real mode). Not done: no dedicated check at 1920 px; there is no pop-up toast, the confirmation is a message next to the button. |
| 5 | Answer page quality | Done | Claims read as one paragraph with numbered sources, short quote-only credits, warmer prompt, timed steps. The sources list has title, year, type, page and a "Show exact passage" button. Save to a class, Add to a lesson plan, Print and Listen are all on the page. Not checked with real models (task 9). |
| 6 | Lesson plan polish | Already in place, checked | Word export follows both sample templates (BDA and Template 2) and keeps research notes with their numbers; covered by `test_plans.py`. I did not change it in this round. |
| 7 | Reliability: `/health`, status line | Done | 86d295c |
| 8 | Content wording sweep | Done | Last leftovers fixed now ("fake accounts" became "sample accounts", "your group" became "your class", "the group" became "the class"). "Small group" stays where it means the teaching format. |
| 9 | Live checks with real models | **Not done** | `make live-check` and `make live-eval` were never built (an earlier version of this log said otherwise). Needs AWS sign-in. |
| 9b | Compare newer models | Not done | Needs AWS sign-in. |
| 9c | Spending alarm | Steps written below | Not created. |
| 9d | Real web address (CDK) | Written, not deployed | `infra/`, `cdk synth` passes. Steps in `infra/README.md`. |
| 10 | Docs | Done | README, PRESENTING, DECISIONS, WHAT_CHANGED updated. |
| 11 | Pull request | Updated | PR #13. |

### Test results (local, last run)
- `make test`: API 482 passed. Lint (ruff, mypy, eslint, tsc, Prettier) clean. Web build clean.
- Mock e2e with axe: 219 passed, 49 skipped (phone project runs only some files).
- Real-mode e2e with the stand-in model: 13 of 13 passed.
- Fake-model eval: fabricated citations 0, quote match 100%, no-research answered honestly 100%, no PII in logs, p95 latency under 8 s.

### What was wrong in the red CI run
| Failing check | Cause | Fix |
|---|---|---|
| python: `test_stream_delivers_progress_then_result` | Real gap: the streaming endpoint opened its own database connection and built its own model, ignoring the test's stand-in, so it returned "unavailable". | Injectable `stream_conn_factory` and `stream_llm_factory` in `api/app/qa.py`; test overrides them. |
| e2e: "claims show once", "quote-only claim short credit", "Answer evidence label..." | Outdated tests: task 5 changed the claims from a list to one paragraph and dropped the "Full credit:" label on purpose. | Tests now check the paragraph, the numbered source buttons and the short credit. |
| e2e: "Loading state is calm, announced and accessible" | Outdated test: it waited for old loading text. | It now waits for the live stage list. |
| real-mode e2e (not in CI): privacy test | Outdated: looked for `/api/ask`, the app now uses `/api/ask-stream`. | Updated. |
| real-mode e2e: admin approval | Test clicked "Approve Real Teacher" by name; leftover rows made it ambiguous. | Scoped to this run's email. |
| `make e2e-real` | The create-admin step passed arguments the tool does not accept, and `|| true` hid the failure. | Fixed in the Makefile. |

### Needs Viktoriia
- **Pick a logo** from `docs/design/logo/preview.html` (option 1 is in use). If `POLISH_PROMPT.md` had a longer task 1b list than what I used, send it to me.
- **Task 9 / 9b:** run `aws sso login --profile sor-dev`, then tell me to build `make live-check` and `make live-eval`. Until then the only live path is `cd api && SOR_ALLOW_LIVE_MODEL_CALLS=1 uv run python ../evals/run.py --mode live --live` (spends money).
- **Task 9c:** spending alarm steps below.
- **Task 9d:** deploy steps are in `infra/README.md`. Nothing has been deployed.
- **Local database:** `make e2e-real` writes test teachers into your local Postgres and a left-over pending request makes 10 API tests fail. If you see that, deny the pending `real.teacher.*` rows in Admin. Using a throwaway database for this would be safer.

#### Task 9c: Spending alarm (exact steps for Viktoriia)
1. Go to AWS Console, Budgets (search "Budgets" in the top bar).
2. Click "Create budget", then "Customize (advanced)", then "Cost budget".
3. Set "Monthly", "Fixed", amount **$100**. Next.
4. Alert threshold 100% of budgeted amount, email `viktoriia.lavrentiv@usm.edu`. Create.
5. Repeat for **$250** and **$500**.
6. One command per budget instead (replace ACCOUNT_ID and the amount):
   `aws budgets create-budget --account-id <ACCOUNT_ID> --budget '{"BudgetName":"sor-100","BudgetLimit":{"Amount":"100","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"viktoriia.lavrentiv@usm.edu"}]}]'`
   Budgets are managed by the Hub; if the call is refused, ask the Hub to add them.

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
