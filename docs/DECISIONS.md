# Decisions log

Future sessions: read this file at the start. Append every new decision (date, question, answer, how it was interpreted).
Decisions are Viktoriia's unless noted.

## 2026-11-19 — Phase 0 kickoff questions

| # | Question | Answer | Interpretation / action |
|---|---|---|---|
| 1 | Folder layout: (a) Phase 0 names `web/ api/ ingest/ infra/` + `git mv` source_search into `ingest/`, or (b) keep team names | "Terraform is fine" | Read as: removing the empty placeholder and Terraform folders is fine. Go with (a). **Confirm if that reading is wrong.** |
| 2 | `backend/requirements.txt` | Delete it | Delete; real deps go in `api/pyproject.toml`. |
| 3 | License | Skip for now | No LICENSE change. Tracked in `docs/OPEN_QUESTIONS.md` (choose license + copyright holder; check Hub/MDE requirement). Existing MIT `LICENSE` stays untouched meanwhile. |
| 4 | Commit CLAUDE.md, AWS doc, docs/reference? | Commit none of them; only for Claude's use | Add `CLAUDE.md`, `.claude/`, `docs/AWS_SETUP_SAFELY.md`, `docs/reference/`, `docs/PLAN.md`, `docs/DECISIONS.md` to `.gitignore` (kept locally only). |
| 5 | CDK language | Python | `infra/` is Python CDK. ADR to follow. |
| 6 | Python/JS tooling | OK | uv for Python, npm for web, Python 3.12 in Docker. |
| 7 | Wireframes | Ask when needed (Phase 3); user supplies HTML export from artifacts | Proceed without `design/wireframes/` for now. |
| 8 | Self-host Lexend + Atkinson Hyperlegible (SIL OFL) | "surels" (yes) | Self-host with license files. |

## Standing instructions
- Save all future decisions here.
- Full plan lives in `docs/PLAN.md`.

## 2026-11-19 — Commit attribution
- No "Co-Authored-By: Claude" or "Generated with Claude Code" lines in commits or PRs. Everything should look like Viktoriia's own work.

## 2026-11-19 — Phase 1 choices made without asking (change if you disagree)
- Approval rule: copy/store + AI use + excerpt display + third-party review must be ticked; redistribution and derivatives are recorded only. Attribution text and an uploaded license snapshot are required. See ADR 0002.
- Myth list is a draft of 6 myths pending SME review. Standards loader is ready (`python -m app.seed standards file.csv`, columns standard_id,state,grade,domain,description); waiting for the Mississippi file.
- Foundational allow-list entries have no URLs yet.

## 2026-11-19 — Curated sources loaded (`ingest/curated_sources.yaml`)
- Viktoriia supplied a curated list. `uv run sor-ingest curated` loads it (use `--dry-run` first). It replaces the old `allowlist` command and `allowlist.json` (removed).
- Rules I applied: `ready`/`verify` entries -> review-queue candidates, never auto-approved. `permission`/`quote_only` entries -> parked as `rejected` with an "ON HOLD" note, so they cannot reach the corpus. Decisions a human already made (approved/rejected) are never changed; only curation metadata is attached.
- Schema change (migration 0002): `government_guide` source type, plus `curated_id`, `publisher`, `jurisdiction`, `priority`, `used_for`, `foundational_allow_list`, `curation_status`, `curation_note`.
- Result on the local DB: 11 new candidates, 3 parked, 10 existing rows matched to curated entries. 7 approved sources stayed approved.
- Pending, for Viktoriia to decide: see OPEN_QUESTIONS 8-11.

## 2026-11-19 — Re-open, audit, holds, evidence label (Viktoriia)
1. **Re-open action.** Admin can re-open rejected -> candidate and approved -> candidate. A reason is required. Who, when, why are logged in the `source_audit` table. Source status is **never changed directly in the database**: a DB trigger refuses any status change that has no actor and reason, and writes the audit row itself (migration 0003). Approve/reject decisions are logged the same way. Claude must not run `UPDATE sources SET status` by hand.
2. **src_0084 and src_0096 (CC BY-NC-ND): no-derivatives decision is NOT made.** Re-opened to candidate (done through the new endpoint). Their curation status stays `quote_only`. Passages of any source that is `permission` or `quote_only` are excluded from retrieval by the `retrievable_passages` view, even if someone approves them. **Retrieval code must read only that view, never the `passages` table.** Wait for Aidan.
3. **Put Reading First, NSW review, REL PLC guide:** stay candidates, note "team intends to include; awaiting Aidan's license sign-off."
4. **URLs:** comprehension guide https://ies.ed.gov/ncee/wwc/practiceguide/14, English learners guide https://ies.ed.gov/ncee/wwc/practiceguide/19 (added to the YAML and the database).
5. **Evidence label rule (closes open question 12).**
   - WWC practice guides: store the guide's own rating (Strong / Moderate / Minimal) on the passages of each recommendation; Strong -> "Very sure", Moderate -> "Fairly sure", Minimal -> "Not sure yet".
   - Other government guides (England, Australia, NSW, Put Reading First, REL tools) support an answer but never raise the label alone, because they mostly summarize the same research. They carry `evidence_role = summary`.
   - Count independent evidence, not documents or passages: one source counts once.
   - Implemented in `api/app/evidence.py` (tested). Rating extraction is in `ingest/sor_ingest/ratings.py`; it runs for WWC practice guides and warns when it finds no ratings.
   - **My additions (please confirm):** unrated primary evidence follows the old CLAUDE.md idea: 2+ independent reviews (meta-analysis or National Reading Panel) -> Very sure; 1 review or 1 study -> Fairly sure. An unrated passage from a WWC guide does not raise the label. Overlap between a meta-analysis and the NRP is not detected.
6. In local dev (`AUTH_MODE=dev`) the audit actor is `dev-admin`. Real names appear once Cognito is on.

## 2026-11-19 — Open question 13 closed: unrated evidence rules (Viktoriia)
- 2+ independent reviews or meta-analyses that agree -> **Very sure**. 1 review or meta-analysis -> **Fairly sure**.
- 1 single study -> **Not sure yet**, unless large and controlled (randomized, OR >= 1,000 students with a comparison group) -> **Fairly sure**.
- Studies that disagree -> cap at **Not sure yet** and the answer says the research is mixed (`EvidenceResult.mixed`).
- Unrated WWC passages do not raise the label (confirmed).
- Overlap detection: accepted limitation for the PoC. The National Reading Panel and any meta-analysis published before 2001 count once together. Documented in ADR 0003.
- Implemented in `api/app/evidence.py`. Study design (randomized, sample size, comparison group) is entered in the admin approval form (migration 0004).
- **My interpretations (flag if wrong):** (a) the "disagree" cap applies to the whole label, even over a WWC Strong rating; (b) two or more agreeing small studies still stay at Not sure yet, because the rule only lifts a single large controlled study; (c) who decides that a passage "contradicts" the answer is Phase 2 (the claim-support verifier supplies it).

## 2026-11-19 — Push and accessibility (Viktoriia)
- Push `viktoriia/foundation` to GitHub (no merge to main): nothing should exist only on the laptop.
- The admin page counts for accessibility: Playwright + axe (WCAG 2.0/2.1 A and AA) run on the status tabs, review form, Re-open panel and error state; plus checks for 48px targets and a visible focus ring. `make e2e`, and a CI job.

## 2026-11-19 — Verified ratings, page labels, chunking fixes (Viktoriia)
- **src_0011 ratings verified** by Viktoriia against the official WWC page: Rec 1 Minimal, Rec 2 Strong, Rec 3 Strong, Rec 4 Moderate. Recorded with `sor-ingest verify-ratings` (sources.ratings_verified_*, logged in source_audit).
- **Ratings are usable only for a verified source.** `retrievable_passages` returns `evidence_rating` only when the source's ratings are verified. Re-processing with changed ratings withdraws the verification. Ratings on src_0120, src_0125, src_0126 are extracted but NOT verified, so they are hidden.
- **Page numbers:** `page` = PDF page, `page_label` = printed label (PyMuPDF `get_label()`), falling back to the PDF page. Teachers see labels.
- Dropped by the parser: running headers/footers, page numbers, tables of contents, reference lists, author bios, acknowledgements, disclosures, glossaries (all sources, not only src_0123), single-letter headings, the "Overview of Recommendations" table.
- Chunking: target 300-500 words, hard max 600, passages under 150 words merged into a neighbour unless that would cross a recommendation, rating or grade. Section heading is the first line of each passage.
- **My choices (flag if wrong):** (a) the glossary skip is global, so src_0125's glossary (3 pages) is skipped too; (b) the src_0120 checklist stays as 5 short passages, one per recommendation, because merging neighbours would mix their ratings; (c) src_0120 rates Recs 4-5 as "Low", which is outside Strong/Moderate/Minimal, so those are left unrated until Viktoriia decides.

## 2026-11-20 — Low = Minimal, glossary skip, journal front matter (Viktoriia)
- **"Low" is stored as Minimal** ("Not sure yet"). Older WWC guides (2009 RTI guide) used Strong/Moderate/Low; Low is the same bottom tier. Recorded in ADR 0003.
- **Glossary skip stays global** (also skips the src_0125 glossary).
- **Journal front matter is filtered** on the first two pages: article history (Received/Accepted/Published), licence and copyright lines, DOI lines, author lists and affiliations, "A R T I C L E I N F O". Titles, keywords and abstracts are kept.
- After "Low" was recognised, src_0120 Rec 2 changed from Moderate to Minimal. Ratings for src_0120, src_0125, src_0126 are extracted but unverified (hidden from retrieval) until Viktoriia checks them against the guides.

## 2026-11-20 — More ratings verified; src_0125 Rec 5 extraction fix (Viktoriia)
- **src_0120 (all 5) and src_0126 (all 4) ratings verified** against the official WWC pages.
- **src_0125 Rec 5 was extracted as Minimal; the WWC page says Moderate.** Cause: in the appendix each recommendation's title line comes first and its "Level of evidence" heading after it, so Rec 5's title line sat under Rec 4's leftover "Minimal Evidence" heading and the extractor took that. Fixed in code (a recommendation-start line does not take a rating from a heading that already has other text under it); no hand edit. src_0125 stays unverified until Viktoriia has seen the 5 re-extracted lines.

## 2026-11-20 — src_0125 verified; Bedrock access findings
- **src_0125 ratings verified** (Rec 1 Strong, Rec 2 Moderate, Rec 3 Minimal, Rec 4 Minimal, Rec 5 Moderate). All four WWC practice guides with ratings (src_0011, src_0120, src_0125, src_0126) are now verified; 146 passages carry a usable rating.
- **SSO profile `sor-dev` works** (account USM-SOR-ADA-32, role msaih_IsbUsersPS).
- **The Hub's service control policy explicitly denies `bedrock:ListInferenceProfiles` and `bedrock:ListFoundationModels`.** We cannot list enabled models; do not try to work around it. Model IDs come from AWS documentation and are confirmed only by a real call (needs Viktoriia's OK first).
- Documented IDs (not yet confirmed in the account): Haiku `us.anthropic.claude-haiku-5-5`; Sonnet `us.anthropic.claude-sonnet-5` (documented as "Claude Sonnet 5"); Titan embeddings `amazon.titan-embed-text-v2:0` (1024 dims). All go in config, never hard-coded.
- **Pending Viktoriia's OK:** 3 tiny test calls (1 each to Haiku, Sonnet, Titan; well under 1 cent) to confirm the IDs, plus a config file holding them. No embeddings or evals run until she has seen a cost estimate and approved it. Titan V2 price and region support were not in the searchable docs: check the Bedrock pricing page for the estimate.

## 2026-11-20 — Model test calls all denied (Viktoriia approved the calls)
- Added `config/models.yaml` (fast Haiku, large Sonnet, Titan V2, 1024 dims; env overrides).
- 1 tiny call each: **all three returned AccessDeniedException (403)**. Haiku: explicit deny in an SCP ((id withheld)). Sonnet and Titan: explicit deny in the permissions boundary `StorefrontModelBoundary`. No alternatives tried. Waiting on the Hub. Pricing/cost estimate not done (stopped per instruction).

## 2026-11-20 — Model policy, Sonnet 4.5 denied, local embeddings (Viktoriia)
- **Source of truth for allowed models: the Hub's IAM permissions boundary `StorefrontModelBoundary`**, as read by Viktoriia in IAM > Policies. It allows only `anthropic.claude-haiku-5-5` and `anthropic.claude-sonnet-4-5-20250929-v1:0` (inference profiles and foundation models, any region). No Titan or other embedding model.
- **Test call, `us.anthropic.claude-sonnet-4-5-20250929-v1:0`, us-east-2: AccessDeniedException**, explicit deny in the org SCP (id withheld) (the same SCP that blocks Haiku 5.5). So both allowed models are blocked by the SCP. Other regions not probed (Viktoriia asks the Hub). Logged as OPEN_QUESTIONS 15.
- **Config** (`config/models.yaml`): generation and claim check = Sonnet 4.5 for now; Haiku 5.5 recorded as `intended_fast`, not used until the SCP is resolved.
- **Embeddings: local BAAI/bge-small-en-v1.5, 384 dims** (ADR 0004, migration 0008). `embedder.py` reads the config; Titan code and default removed. All 1,619 passages embedded locally (`sor-ingest embed`). This departs from the CLAUDE.md stack table (Titan V2, 1024); CLAUDE.md should be updated by Viktoriia.
- **My choices (flag if wrong):** added a `sor-ingest embed` command that fills missing embeddings from stored text instead of re-running `process --all`, so verified ratings are not touched; chose `fastembed` (ONNX) over sentence-transformers/PyTorch to keep the container small.
- **Not built yet:** the Q&A engine. With every Claude call denied it cannot be tested live, so I stopped for Viktoriia's decision (build against fakes now, or wait for the Hub).

## 2026-11-20 — Q&A engine built against fakes (Viktoriia: "yes, build it; no evals, no live calls until I approve")
- **CLAUDE.md updated** (local only, gitignored): embeddings = local BAAI/bge-small-en-v1.5 (384 dims), models from `config/models.yaml`, ADR 0004; LLM row now names the two boundary-allowed models and the SCP block.
- Engine, verifier, router, Presidio redaction, hybrid retrieval, rate limit, kill switch, `query_log`, eval harness and `make eval` are built and unit-tested (87 tests) with fake model clients. **No live model call was made.** See ADR 0005.
- **My choices (flag if wrong):** `QA_ENABLED` defaults to off; model and verifier return structured output through a forced Converse tool; a quote needs >= 3 words and matches exactly except whitespace/typographic quotes; fewer than half of claims verified -> honest fallback; the myth correction is shown only if the myth has linked passages; threshold 0.70 (calibrated on 16 free local queries); no streaming; `make eval` runs the free retrieval-only mode.
- **Retrieval-only eval, first result:** 7 of 9 no-research/out-of-scope questions are caught before any model call (all 4 out-of-scope; fractions and photosynthesis still retrieve passages). All 18 real questions find passages.
- **Cost estimate (Sonnet 4.5, $3/$15 per M tokens, unconfirmed on AWS's own page):** about $0.03 per answered question, about $1.15 per 30-question eval run including the baseline.

## 2026-11-20 (overnight) — Commit the team docs (Viktoriia)
- Reverses the Phase 0 decision #4: `CLAUDE.md`, `docs/PLAN.md`, `docs/DECISIONS.md` and `design/wireframes/` are now committed. `docs/AWS_SETUP_SAFELY.md`, `docs/reference/` and `.claude/` stay ignored. `sor-frontend/` (the frontend session's worktree) is ignored.
- Scan before committing: gitleaks found nothing in any of them; the wireframes' embedded assets were decoded and had no emails, phone numbers or keys.
- **Removed:** the Hub's AWS organization ID and the SCP policy ID (in DECISIONS.md, OPEN_QUESTIONS.md and config/models.yaml), because the repo is public. They now read "id withheld". Because the two unpushed model/embedding commits contained them, those two local commits were rewritten before the first push (history is otherwise unchanged). Kept: the permissions-boundary policy name `StorefrontModelBoundary` (needed to talk to the Hub), team first names (Aidan, Kritika), and `sor-dev` / role names.

## 2026-11-20 (overnight) — Team questions in the eval set; router and threshold change
- `ingest/scripts/pdf_to_md.py` converts each PDF in `docs/reference/` to `.md` next to it (`docs/reference/` stays gitignored). The license checklist PDF yields almost no text (a form); the other three convert fine.
- Added the team's teacher-facing questions with `source: team` (t01-t06): Viktoriia's five from CSC 414 plus "What words should come first?" from the meeting notes. Left out Abdullah's five (student-facing, e.g. "Can you point to the letter...") and the two lesson-plan questions (OPEN_QUESTIONS 20).
- **Finding:** two team questions (digraphs sh/ch; "look at the picture") scored 0.65-0.68 and were wrongly treated as "no research" at the 0.70 threshold, while off-topic questions score up to 0.75. **Change (mine, flag if wrong):** `min_similarity` 0.70 -> 0.62, plus a router rule: a question with no reading/literacy vocabulary at all (fractions, photosynthesis, sourdough) is answered "no research" with no retrieval and no model call. Tests cover both lists. Retrieval-only eval now passes all three of its checks.
- `myth_id` in questions may be a list (any one counts): the team's picture question matches two myths' cues.

## 2026-11-20 (overnight) — Decodability checker (Phase 4, item 1)
- Built in plain code, no AI: `api/app/decodable/` = CMU Pronouncing Dictionary (`cmudict` package, ARPAbet) + a grapheme-phoneme table + backtracking alignment of spelling to pronunciation using only the taught graphemes. Per word: `decodable | heart_word | not_decodable | unknown`, a plain-language reason, the graphemes, and (for failures) the untaught graphemes it needs. `decodable` is true only for status `decodable`; a heart word is allowed but never labelled decodable; unknown words (not in the dictionary, or with a symbol) are never allowed.
- Inputs: taught graphemes by name (`sh`, `a_e`, `ee`...), an explicit heart-word list, and optionally the `grapheme_scope` order (`taught_through(scope, n)`). Seeds are drafts (OPEN_QUESTIONS 21).
- **My choices (flag if wrong):** soft c/g not taught by default; doubled consonants count as the single consonant; final "s" /z/ for words of 3+ letters; a split digraph needs a final "e" and only consonant graphemes in between; the failure explanation searches the full table for the cheapest alignment and lists the untaught graphemes it uses.
- 45 unit tests (digraphs sh/ch/th/ck/ng/nk/wh, silent e, blends, doubles, plurals, x/qu, vowel teams, r-controlled, heart words, unknown words, inputs, seeds). Spot check: 57 of 59 common K-1 words pass with a typical taught set; "bunny" and "happy" fail (final y).

## 2026-11-20 (overnight) — Phase 4 endpoints behind the fake model (see docs/API_CONTRACT.md)
- Endpoints built: `/api/group-plan`, `/api/story`, `/api/decodable/check`, `/api/stuck`, `/api/training/topics[/{id}]`, `/api/refresher/today`, `/api/feedback`. Model-backed ones share `/api/ask`'s guard (kill switch off by default, per-user rate limit) and its path: retrieve, generate cited claims, verify (retrieved ids, verbatim quote, claim check), rule-based label. Everything else the model writes is an "idea", type-checked and size-capped. 165 tests, all with fake clients; nothing ran against a real model.
- **Changes to the frontend's proposed types (also listed in the contract):** (1) every response gets `disclaimer`, `content_last_updated`, `query_id`; `AnswerResponse` gets `query_id`; (2) `Story` keeps `words: string[]` and adds `checks`, `all_decodable`, `flagged`, `evidence_label`, `mixed`, `research_says` (the checker's per-word marks had nowhere to go); (3) `MistakeResult` adds `research_says` (the cited basis was missing); (4) `Feedback` adds `query_id`; (5) `mixed` added wherever there is an `evidence_label`; (6) the client sends no `Authorization` header: it must; (7) `Refresher.is_true` is always true for now and `picked` is static (I did not know what it is for); (8) errors are `{detail: string}` with 422/503 and plain-sentence details, including validation errors.
- **My choices (flag if wrong):** practice words in a plan are dropped unless they pass the checker (heart words for "tricky-words"); a plan "story" is dropped unless every word is allowed; stories get 1 try + 2 repairs, then are returned flagged (never called decodable) rather than hidden; a story's model-written title is replaced by "Story for s, a, t" when any title word is not allowed; mistake pairs are never stored (only a count and the pattern id); names in a pair are refused via Presidio; the refresher's statement is a verified claim and its explanation the next claim or the exact quote; feedback with an unknown `query_id` is stored as its own row.

## 2026-11-20 (overnight) — Closed-access accounts (backend only)
- Tables (migration 0009): `users`, `access_requests`, `access_audit`, `revoked_tokens`. Request status changes are logged by a database trigger and refused without an actor and a reason (like `source_audit`). One pending request per email. No student data anywhere.
- Endpoints in `docs/API_CONTRACT.md`: request access, admin list/approve/deny, accept-invite (added by me: someone has to set a first password), sign-in, sign-out, me. No public sign-up. The first admin is created from the command line with a prompted password (`python -m app.users create-admin`).
- **Tokens are verified as Cognito's will be** (`api/app/auth.py`): RS256 only, signature by `kid` from the issuer's JWKS, `iss`, `client_id` (and `aud` if present), `token_use=access`, `exp` required, revoked `jti` refused. `AUTH_MODE=local` signs with a dev key under `data/local/` and serves its JWKS at `/dev-issuer/.well-known/jwks.json`; Phase 5 changes only the issuer, client id and JWKS URL settings. Every request also checks that the person's `users` row is active (and an admin, for admin endpoints), so disabling a user or demoting an admin takes effect immediately even on a still-valid token.
- **Passwords:** scrypt (n=2^15) with a per-user salt, at least 12 characters; invite codes are stored only as a sha256 hash, valid 24 hours, single use. Sign-in: 5 failures per email and per address per 15 minutes then 429; one identical 401 for a wrong password, an unknown email and a disabled user; a dummy hash is checked for unknown emails so timing does not give them away. Request-access: 3 per hour per address, identical answer for known, pending and new emails.
- **My choices (flag if wrong):** tokens last 60 minutes with no refresh token; limiters are in memory (per instance); the client address is the socket peer (behind App Runner this needs X-Forwarded-For handling in Phase 5); `auth_mode` default stays `cognito` and fails closed, `dev` still bypasses everything for local work; existing admin endpoints (`/admin/...`) now also check the active admin row in `local`/`cognito` modes.
- 189 tests pass (23 for accounts, including forged, expired, wrong-issuer, wrong-client, alg-none and HS256 tokens).

## 2026-11-20 (overnight) — Draft myth links (SME review required)
- Table `myth_link_proposals` (migration 0010), seed `api/seed/myth_link_proposals.json`, tool `app/myth_links.py` (`load | list | approve | reject`). 9 proposals for the 6 myths, status `proposed`, loaded into the local database. **The engine still reads only `myths.passage_ids` (empty), so nothing is shown to teachers.** Only `approve` appends to it, and only with a reviewer name and a note (stored with a timestamp). The loader checks every proposed quote is verbatim in a retrievable passage; re-loading never touches a reviewed row.
- I read the candidates before proposing them (retrieval alone returned many near-misses). Honest result per myth: three-cueing 2 (WWC "discourages guessing strategies"; AERO names multi-cueing), picture-guessing 2 (WWC "guessing ... using beginning letters or pictures"; England's framework), natural reading 2 (AERO "must be taught systematically"; England's framework), learning styles 1 (partial, SEND-only), leveled-only 1 (indirect), dyslexia/reversals 1 (partial). Each has a `relation` (refutes / partly / supports_alternative) and a rationale that states its limits. Two of the three direct sources are government summaries, which never raise the evidence label (rule 2).
- The corpus does not hold direct refutations for 3 of the 6 myths (OPEN_QUESTIONS 26).

## 2026-11-28 — Sky redesign (branch `viktoriia/sky-redesign`, from `viktoriia/frontend`)
- **Old "Tomorrow's groups" and "group plan" screens are gone.** They kept device-only groups (Group A/B/C in localStorage) and called `/api/group-plan`. They are folded into **My groups** (server-backed folders) and the **group folder**; a small group plan is now a lesson plan from the `small_group_intervention` template. `/teaching/groups` and `/teaching` redirect to `/groups`. The old `getGroupPlan`, `lib/groups.ts` and `AddToGroup` were removed. The backend `/api/group-plan` endpoint stays (unused by the UI).
- **Targets stay 48px** (CLAUDE.md), not the 44px in DESIGN_RULES or the mockup's 34px chips.
- **Home "Today's reading block"** has no schedule data behind it. It shows up to three of your groups with their rule-based next topic and a "Plan it" link, with no invented clock times. **The research quote** is today's cited 1-minute refresher (cached per day in sessionStorage so Home does not call the model on every visit); the card hides if the service is off.
- **Make a story** fills the sounds from the group's skills on screen (same rule as the server) and saves with an explicit "Save to <group>" button. It does not send `group_id` to `/api/story`, because that saves a story on every regenerate. The backend support stays.
- **Why is a kid stuck?** keeps the word-and-what-was-said form (the only input the backend takes). The symptom chips fill in an example pair to edit. The result shows the one matched reason with its evidence label; the server returns one pattern, not a ranked list.
- **Research library** is a static page of what the library covers with "Ask about this" links, because there is no teacher-facing sources endpoint (OPEN_QUESTIONS below).
- **Search (Ctrl/Cmd+K)** searches your groups, saved plans and main pages.
- Group names and plan text are name-checked by the server. Mock mode uses a small name list only to demo the refusal.
- Plan drafts are stored by the server and kept with "Save plan"; the plan page shows research steps and "Our suggestion" steps separately.
- Lexend and Atkinson are removed (nothing uses them); Bricolage Grotesque and Hanken Grotesk replace them.

## 2026-11-28 — Lesson planner and group folders (backend, branch `viktoriia/lesson-planner`)
Everything below ran against the fake model (`LLM_MODE=fake`) and local BGE embeddings. No AWS call was made. PR #5 (frontend) is closed, so its base could not be changed; the frontend branches from `viktoriia/frontend` and opens a new PR into `main`.

**Groups and privacy**
- A group holds a name, a grade, a colour key, focus skills, skill statuses and items (plans, stories, saved answers) with an outcome. Nothing describes a child. Tables: `groups`, `group_items`, `group_skills`, `saved_items`, `lesson_plans` (migration 0012). A teacher's own id only; another teacher's id is a 404, never a 403.
- Every free-text field (group name, focus skills, skill keys, item notes, plan title, plan section edits, materials, the skill, saved-answer titles) goes through `privacy.clean_text`: if redaction would change it, it is refused with a 422. **Message:** the Q&A has no such 422 (it redacts silently); the only existing "no names" 422 is the mistake helper's ("Please enter only the word and what the child said. No names."). That sentence talks about words a child said, so I wrote one for groups: "Please leave out names of children, schools and people. Describe the group instead, for example 'Tier 2 group'." Same status, same mechanism. Change it if you want identical wording.
- **Finding:** the small spaCy model reads "Tier 2" as a person. `clean_text` neutralises "tier 2", "grade 1", "room 4" and "group K" before the check (the stored text is unchanged). Known limit: a lone first name with no context ("Maria") is not always detected. The UI hint and the teacher's own care are the other layer; see OPEN_QUESTIONS 30.
- **Redaction masked "IEP" as an organisation** (so "write an IEP goal" reached the model as "write an [ORGANIZATION] goal"). Fixed two ways: a short list of school acronyms (IEP, RTI, MTSS, ELL, ESL, SPED...) is never masked, and the engine also runs the router on the raw question to catch out-of-scope wording.

**Router (rules kept, five refusals added):** assigning a child to a tier, writing IEP goals, deciding eligibility, and recommending a product (also "what program should I use", "recommend an app"). Phrases about how tiers or IEP teams work in general still pass. Added reading words the router did not know (vowel, prefix, suffix, morphology...): without them "a lesson on vowel teams" was wrongly "no research".

**Grade topics** (`config/grade_topics.yaml`): labelled "Typical topics", with a note that they will be checked against the Mississippi CCR file (OPEN_QUESTIONS 3). **I reordered grade 1** to short vowels, digraphs, blends, silent e, endings, fluency (your list had short vowels after silent e; teaching order matters for `/next`). Some topics carry the graphemes they add, which pre-fill "Make a story". Draft, needs an SME (OPEN_QUESTIONS 27).

**`/next`** is rules only: the first topic in the grade's order not marked taught, plus up to two earlier items whose outcome was `worked`, with a one-sentence reason.

**Lesson plan draft**
- Pipeline: redact -> route -> retrieve -> one model call (research claims plus every template section plus adaptations) -> the same verifier as Q&A (`features.ground`). The model never sees the group name or any child detail; only grade, skills and the template.
- A plan is stored as a **draft** when generated and becomes yours only when you save it (`PUT ... {"saved": true}`). **Why:** if the client could post a plan, it could post invented "research". Now the server is the only writer of research steps; edits (PUT) may change only suggestion text, and a research step cannot be edited. Saving a plan made for a group adds the `group_items` row; deleting a plan removes it. Unsaved drafts older than 7 days are deleted when you next draft.
- **`kind`:** a step is `research` only when it is a verified, cited claim (its text is the claim). A research step sits just before the step it supports (the model names which step applies which claim via `claim_index`; only claims that passed the verifier can attach). Verified claims no step claimed come first as "Research behind this lesson". Every template step is `suggestion`.
- **Standards:** a standard section holds only the code the teacher typed (plus the official wording once the standards file is loaded). The model never writes standard text. A code is free text up to 30 characters.
- **Adaptations:** one list per profile (not for whole class). Each change is an accommodation or a modification; a modification always carries "Check with the IEP team." If the model gives none, defaults are used (ideas, not research). Same grade-level standard, adapted instruction. OPEN_QUESTIONS 31.
- **With a group:** grade and skills come from the group. Skills marked taught are skipped except a one-minute warm-up; up to two earlier `worked` skills are reviewed; a template that worked is kept. `built_from` reads like "Grade 2 group. Skips ee (taught), reviews vowel teams (worked Nov 24), keeps the Gradual release format that worked." Without a skill, the group's next topic is used.
- Stories: `POST /api/story` takes `group_id`; with no sounds it uses the sounds from the group's taught and in-progress topics (at most 12), and the story is saved to the group (`saved_item_id`). Saved answers go through `POST /api/saved-items`, which refuses any source whose passage text is not in the library word for word.
- Output length: `plan_max_output_tokens` 3500 (a BDA plan has about 20 sections).

**Export (python-docx).** `bda` follows the teacher's BDA .docx: one two-column table, same bands and order. I corrected the template's typo "General Informatition" and shortened "Formative Assessment"/"Summative Assessment" to the template's "Formative"/"Summative". `gradual_release` follows Template 2 (title, teacher/date line, standards, audience, objective, assessment, Opening, I Do, We Do, You Do, Closing). The other two use a simple heading layout. Footer on every page: "Draft made with Reading Helper. Review before use." **Added by me:** research notes keep their [n] numbers, and a Sources list plus the disclaimer close the document, so nothing cited loses its source on paper. Teacher name and date are left blank lines (we never store the teacher's name on a plan).

**Checklist** (`POST /api/lesson-plans/{id}/check`, no model): objective measurable, standard named, modeled -> guided -> independent present, a formative check, a plan for early finishers. It checks the plan, not the teacher, and says so. I do not have the Teacher Growth Rubric file, so the five items come from the project brief (OPEN_QUESTIONS 28).

**Standards (structure only).** The `standards` table already existed (`standard_id, state, grade, domain, description`), so I kept it instead of adding a second one; code = `standard_id`, strand = `domain`, text = `description`. `api/seed/standards/ms_ccr_ela_k3.csv` is header-only with a README. `GET /api/standards?grade=` lists rows (empty today).

**Retrieval quality (A7)**
- The eval set grew from 38 to **92** questions: 20 planning questions (`l01-l20`), 8 core, 4 myth, 14 no-research (8 are "hard": reading words but not in the library), 6 out-of-scope, 2 PII. Still drafted by Claude, not SME-reviewed (OPEN_QUESTIONS 17).
- **Calibration** (`uv run python ../evals/run.py --mode calibrate`, report in `evals/reports/20261128-170151-calibrate.md`). Positive = a question that should be answered from the library (63); negative = should not (29).

| min_similarity | answered | recall | precision | no-research caught | wrongly answered |
|---|---|---|---|---|---|
| 0.58 | 69 | 100% (63/63) | 91.3% (63/69) | 79.3% (23/29) | n12, n14, n15, n16, n18, n19 |
| 0.62 | 69 | 100% (63/63) | 91.3% (63/69) | 79.3% (23/29) | same |
| 0.66 | 69 | 100% (63/63) | 91.3% (63/69) | 79.3% (23/29) | same |

  **The three values give identical results, so `min_similarity` stays 0.62.** The threshold filters before top-k, so a question passes if any one passage in the pool scores above it. Best passage per question: lowest among should-answer is 0.679 (t03), then 0.683, 0.695, 0.699; highest among should-not is 0.765 (n12), 0.742 (n19), 0.738 (n14), 0.719, 0.716. The two groups overlap, so no threshold separates them: at 0.70 we would lose t03 and the others and still answer n12. The six wrongly answered questions reach the model; the live eval has to show the model and verifier refuse them (`category: no_research_hard`; the free retrieval gate reports but does not count them). Also fixed: three valid questions (vowel teams, r-controlled vowels, prefixes) were wrongly "no research" because the router lacked those words.
- **Gaps** (read from the top passages, because retrieval recall is 100%): multisyllabic words, morphology and prefixes/suffixes (hits are family activity sheets and generic phonics); spelling and writing; retelling and comprehension in grades 1-3 (only the 2000 panel); students with reading disabilities; reading-rate norms. Candidates are in `ingest/curated_sources.yaml` with `status: candidate` (not loaded; URLs are from memory and must be checked; Aidan's licence review decides).
- `GET /api/library/topics?q=` returns up to 3 topics from `config/library_topics.yaml`, ranked by local embeddings. A test checks each topic's example question finds passages.

**Models (A8):** `config/models.yaml` has a `hub_target` set (Sonnet 5.5 generation; Haiku 5.5 claim check and a reserved `decodability` role) whose ids come from `BEDROCK_SONNET_55_PROFILE_ID`, `BEDROCK_HAIKU_55_PROFILE_ID` and `BEDROCK_REGION`; `MODEL_SET=hub_target` switches. A missing variable is a clear error, never a guess. Prompt caching (`cachePoint` after the system prompt) is off by default (`PROMPT_CACHING`). See `docs/BEDROCK_SWITCH.md`. CORS now allows PUT and DELETE.
- **Story sounds for a group (found while building the frontend):** a grade 2 group's taught topics (vowel teams) hold no consonants, so no story could pass the decodability check. For grades 1 to 3 `sounds_for_group` now starts from the basic single letters, then adds the group's graphemes; the sound limit on `/api/story` went from 12 to 40. Kindergarten groups use only their own topics.

## 2026-11-29 - Classes, settings, activity, templates, activities, behaviors, My learning (backend, branch `viktoriia/lesson-planner`)
Fake model and local embeddings only; no AWS calls. Step 0: no teammate frontend code exists on any remote branch (Christian McKnight's commits are docs, the admin page and merges), so the frontend is built from the wireframes in `sor-frontend/docs/design/teammate/`. Draft PRs #6 and #7 already existed.

- **Grades:** K-5 in `config/grades.yaml`, `enabled_grades: [K,1,2,3]`. New endpoint `GET /api/grades`; 4 and 5 are refused (422). The database now allows 4 and 5 (migration 0013) so enabling them later needs no migration. OPEN_QUESTIONS 35.
- **Classes replace groups.** `/api/classes` (+ `/api/groups` kept as a deprecated alias for one release; same handlers). New fields: `schedule_label`, `readers`, `supports` [{label, count}]. "Working on" is the existing `focus_skills` (also accepted and returned as `working_on`). Activities join a class's history (`item_type: activity`).
- **Support counts:** never stored or shown below 3. 1 or 2 -> `few: true` ("a few") with no number; 0 or none -> label only. Applies to `readers` and every support. Enforced in `app/counts.py` and by database CHECK constraints (tested).
- **Teacher settings** (`/api/me/settings`): helper name (<= 20, name-checked unless it is one of the suggested names), five colours (Midnight, Pine, Plum, Cinnamon `#85400D`, Cobalt) each checked in a test for WCAG >= 4.5 and APCA >= Lc 60 on white and on sky, the only two backgrounds the mascot uses. My choice: I darkened Cinnamon from `#9A4A12` because it failed APCA on sky (Lc 56). Answer style changes only a wording line added to the generation system prompt (`app/style.py`); citations, labels and the verifier never see it. Language is `en` only (OPEN_QUESTIONS 37). Voice choice is ignored while `VOICE_INPUT_ENABLED` is false.
- **Set-up progress** (`/api/me/onboarding`, `PUT /api/me/profile`): four steps (details, grades, helper, classes); `banner: "finish_setup"` while any is left.
- **Your activity** (`GET /api/me/activity?month=`): counts only (kind, topics, areas, standard code), recorded on ask, on keeping a plan, on checking a plan and on building an activity. No text stored. Weeks are Monday to Sunday clipped to the month (the wireframe's Mon-Fri labels would hide weekend work). Teacher-only: tests prove another account and an admin see only their own, and that no admin module reads the table.
- **School templates** (`POST /api/templates`): headings by style, else first-column labels of a table, else bold lines. Structure stored; the file only if no line fails the name check. OPEN_QUESTIONS 40.
- **Check what I wrote** (`POST /api/lesson-plans/check-mine`): name-checked line by line (422), the same Domain I checklist, and up to 3 sentences that mention research are looked up and verified like an answer. We never say a teacher's sentence is right: "this is what my library says about the topic".
- **Class activities** (`POST /api/activities`): words must pass the decodability checker for the class's taught sounds (no heart words); on the board each word's answer is worked out by the checker (which of two walls is one of its graphemes), never taken from the model.
- **Reading behaviors** (`POST /api/behaviors`): who it is about (one student, small group, class; no names), up to 3 picks, ranked by evidence label, with follow-ups. `/api/stuck` also takes `about`. OPEN_QUESTIONS 38.
- **My learning:** saved answers with grade and topic filters; trainings are the teacher's own list (provider type + title + "Spring 2024", name-checked, no admin endpoint reads it); research library with current/foundational counts and passage browsing (retrievable passages only).
- **Five new sources** (`ingest/curated_sources.yaml`, evidence in `docs/license_snapshots/2026-11-29_licence_checks.md`): 1 `ready` (REL Central tip sheet, federal), 2 `verify` (Wiley blocked automated access; Crossref says NC for one and 4.0 vs the repository's 2.5 for the other), 2 `permission`. `process`/`embed` ran but embed nothing: they only process approved sources and all five wait for Viktoriia's approval.

## 2026-11-29 - Source decisions: quote-only, non-commercial, government works (Viktoriia; branch `viktoriia/lesson-planner`)
Fake model and local embeddings only; no AWS calls. **Notify Aidan (owns licence review) of all of the following.**

- **CC BY-NC-ND sources are allowed as quote-only:** `decodable_meta_2024` (src_0084), `pennell_2024` (src_0083), `beginning_texts_2024` (src_0096).
- **CC BY-NC (non-commercial) is allowed:** the app is free and non-commercial. This covers `lindstrom_sandahl_2023_phonics_rct`.
- **Government works approved:** `rel_se_plc_foundational_k3`, `put_reading_first_k3`, `nsw_cese_effective_reading_2017` (the "awaiting Aidan" notes are removed). Approval in the admin queue is still done by Viktoriia; this is the licence decision only.
- **Quote-only in retrieval (migration 0019).** `retrievable_passages` now includes an APPROVED source whose `curation_status` is `quote_only`, tagged `quote_only`, with its recorded attribution (`source_attribution`). `permission` stays excluded even when approved, and so does anything not approved.
  - **How an answer uses one.** The verifier checks the claim's quote against the quote-only passage word for word (same match rule as everywhere: whitespace and typographic quotes/dashes are equal, case is not). If it matches, the claim text is **replaced** by the source's own words in quotation marks plus the attribution (`"..." (credit)`), and the claim is cited to that passage only; the model's own sentence is never shown. If it does not match, the claim is removed (`quote_only_paraphrases` in the verifier summary). The claim check still runs on the quote.
  - **Paraphrase never rests on a quote-only source.** If a claim also cites an open source that contains its quote, the quote-only citation is dropped and the claim stands on the open source. A myth correction (our own wording) is looked up with `include_quote_only=False`.
  - **Tags.** `ResearchClaim.quote_only`, `SourceOut.quote_only` and `SourceOut.attribution` (only set for quote-only), `LibrarySource.quote_only`. The Sources panel still shows the full passage verbatim (a copy, not an adaptation).
  - **Known limit.** In a lesson plan a quote-only claim cannot be matched back to the model's draft step, so it appears under "Research behind this lesson" rather than beside a step. It still shows with its citation.
- **Loader (`sor-ingest curated`).** `quote_only` entries now load as `candidate` (they reach the admin queue) and keep `curation_status = quote_only`; only `permission` is parked as `rejected` with an ON HOLD note. An entry's own `pdf_url` is now used (the IES guides link a landing page). For a source nobody has decided yet, a re-run also refreshes the licence text and an attribution that is still the loader's own text; anything a person edited, and anything decided or reopened, is never touched. Approvals and statuses are never changed by the loader.
- **Sources updated:** `lindstrom_sandahl_2023_phonics_rct` and `downing_2026_multicomponent_rct` -> `ready` (licence text from Crossref/repository because Wiley returned 403 again; open the Wiley pages before approving, see `docs/license_snapshots/2026-11-30_ies_practice_guides.md`). `ies_writing_2012` and `ies_english_learners_2007` -> `ready` (public domain, quoted from p.4 of each PDF) and on the foundational allow-list (both older than ten years; the 2007 guide is the older version of the 2014 guide already loaded). `ies_adolescent_literacy_2008` stays `candidate` (grades 4-12). Every `permission` source is unchanged.
- **Licence strings are now at most 100 characters** for sources waiting for review. **Why:** the review form pre-fills the licence and the API refuses more than 100 characters, so a long string made approval fail with the generic "Please check what you entered" (found for `put_reading_first_k3`, 112 characters). The detail moved into each entry's `note`.
- **Admin review errors.** A refused approval (422) shows the server's list of problems, one per line ("upload the license snapshot first", ...). For `/admin` routes a request that fails validation now returns the same kind of list ("license: String should have at most 100 characters") instead of the teacher-facing sentence; teacher routes are unchanged.


## 2026-11-30: school names stay out; sources embedded

- **School names are not stored or shown.** Sign-up, the top bar and the user menu show the district from the account. Trainings keep a provider type (state, district, school, online, other) instead of an organisation name. **Why:** CLAUDE.md rule 2 says to strip schools before logging or calling the model, and the name check already refuses them. Closes OPEN_QUESTIONS 39.
- **Sources embedded.** After approval, `sor-ingest process --embedder local` and `embed --embedder local` added 283 passages for src_0083, 0084, 0124, 0138, 0139 and 0140. The retrieval eval is unchanged at 69 of 92 questions answered (63 of 63 should-answer found; the same six hard "no research" questions n12, n14, n15, n16, n18 and n19 still reach the model, DECISIONS 2026-11-28). The new sources now appear in the retrieved passages of 40 of the 92 questions (36 of the 63 should-answer questions, plus four of the six hard no-research ones). Five approved sources still have no passages: src_0096, src_0121, src_0130 (no PDF saved) and src_0136, src_0137 (Wiley, OPEN_QUESTIONS 41).
- **Run ingest from the repo root.** The PDF folder (`SOR_PDF_DIR`, default `data/local/pdfs`) is relative to the current directory; run from `ingest/` it looks in the wrong place and downloads into `ingest/data/`.
## 2026-11-29 - Teammate wireframes (frontend, branch `viktoriia/sky-redesign`)
Step 0 result: no teammate frontend code exists anywhere (Christian McKnight's commits are docs, the admin page and merges; the wireframes are PNG/PDF only), so the screens were built from the wireframes. The backend branch was merged into this one.
- **Routes:** /classes (My classes), /activities (+ /:id, /:id/board, /:id/board/teacher, /:id/board/show), /behaviors, /learning/{saved,trainings,library}, /activity, /setup, /plans/check. /groups* and /library redirect (replace, so Back does not loop).
- **Helper:** `HelperProvider` loads settings after sign-in and saves display choices (text size, contrast, read aloud) to the account. The class in use is kept on the device (`rh-current-class`).
- **Left out because of the rules (wireframe conflicts):** school name (sign-up, top bar: CLAUDE.md rule 2; district shown instead), "Keep me signed in" (no refresh tokens yet), "Anything else?" on request access (no API field), grades 4 and 5 chips, Spanish, the voice buttons (flagged off), "Browse standards" (no standards file yet), a second Behavior-style "Save to My learning" for non-answers (saved as an answer built from the cited research and the idea separately).
- **Wireframe vs rules:** Home has no Home nav item (logo is Home); wireframe "Grades K-5" is now "Grades K-3"; wireframe says "Wren" colour as four pastel dots, ours are the five checked colours; wireframe shows the school name beside the teacher's name.
- **Two-screen board** uses a BroadcastChannel between two windows on the same computer; nothing leaves the device.

## 2026-11-30 - Plan page and real-mode run (frontend)
- **Say this and jump list.** A timed plan step shows its script in a separate "Say this" block with Hear it (browser voice); never inside a "Research says" block. "Sections in your template" lists every section; an empty one says "(empty)" in words, not only colour. A chip moves focus to that section's heading.
- **Bug fixed (found only in real mode).** The class list loaded once at start-up while signed out, so after a normal sign-in the sidebar, class switcher and "Build the activity" stayed empty until a refresh. It now loads for the signed-in teacher and is dropped on sign-out. Mock mode hid it because the mock list needs no token; the real-mode e2e now checks it.

## 2026-11-30 - Model choice from the Hub storefront (branch `viktoriia/bedrock-hub`)
- **Claude Sonnet 5.5 is "Not available" on the storefront**, so it is not used. Subscribed in us-east-1: Sonnet 4.5, Haiku 5.5, Haiku 4.5.
- **Choice:** generation = Sonnet 4.5; claim check = Haiku 5.5; backup claim check = Haiku 4.5. Ids and region come from `BEDROCK_GENERATION_MODEL_ID`, `BEDROCK_CLAIM_CHECK_MODEL_ID`, `BEDROCK_BACKUP_CHECK_MODEL_ID`, `BEDROCK_REGION` (default us-east-1) when `MODEL_SET=hub_target`. `MODEL_SET=current` is unchanged (us-east-2 profiles in `config/models.yaml`), so going back is one setting.
- **Backup is explicit, never silent:** used only when `use_backup_claim_check` / `BEDROCK_USE_BACKUP_CHECK` is on; every use logs a warning.
- **Daily cap:** `DAILY_MODEL_CALL_CAP` (default 500 requests per UTC day, in-process) turns Q&A off with a friendly message.
- **Not yet known:** whether the org SCP (OPEN_QUESTIONS #15) also blocks us-east-1. `make bedrock-check` is the first read-only look.
- **CI flake fixed (e2e "class activity ... 1920px board"):** the sample classes were stamped with `now()` one after another and listed newest first. On a slow machine the clock ticked between them, Kindergarten sorted first, and the default class built "Sound Sort" instead of "Rain or Shine Sort". Sample classes now get fixed one-second-apart timestamps, and a regression test makes the clock tick on every read.

## 2026-12-01 - Browser review fixes (branch `viktoriia/bedrock-hub`)
- **Privacy:** the address never holds a question. The ask form stores the typed words in memory under a random id (`#/ask?r=<id>`); the page shows only the server's redacted `question`. An old `?q=` link is wiped from the address and not used; reloading asks again. Saved answers use the redacted title.
- **Planner search:** lesson plans now search with a plain teacher question ("How do I teach sh digraph to first graders?"), the same way as Q&A. The old filler ("...reading instruction with modeling and practice") pulled fluency passages, so "sh digraph" found nothing usable while Q&A found the IES/REL passages. A server error in the planner is always shown (it was hidden when it contained the word "skill").
- **Quote-only credit:** inline credit is short ("Hiebert, 2024", "Pennell et al., 2024"); the full attribution is in the sources panel.
- **Source type:** new `practice_article` (migration 0020, matched by DOI) for Hiebert 2024 and Pennell 2024. The label rules are unchanged: a practice article carries no evidence weight (before: a single unrated study, also "Not sure yet"). It is still held to the recent-years filter.
- **Class ideas vs research:** the claim check also judges each step (`consistent` / `contradicts`, one call, no extra latency) and a plain-code rule drops steps that tell children to guess, use context or picture clues, or ask if a word "sounds right/silly" when the research says to discourage guessing. A step with no clear verdict is dropped.
- **Refusals** show a badge ("Not answered: ..."), not the evidence label. Claims are shown once. Enter submits the ask box (explicit key handler; could not reproduce the failure in Chromium, so this is defensive).
