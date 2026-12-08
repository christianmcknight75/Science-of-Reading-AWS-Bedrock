# Project rules

Reference for the Owl-Ed ("Reading Helper") science-of-reading assistant. Code comments and ADRs refer to the numbered rules below as "project rule N".

## What this is
A research-grounded professional-learning assistant for **K–3 teachers** (Mississippi pilot, designed so it can later be used in other states). The client is the Mississippi Department of Education (MDE) via the USM AI Innovation Hub; the team is Team ADA. It helps teachers turn science-of-reading PD into classroom practice. **Teachers are the only users. Students never use it.**

It is a government proof of concept. The quality bar is: accurate, accessible, secure, cheap to run, easy to hand off.

## Non-negotiable rules
1. **No source, no claim.** Every factual statement in an answer cites a `passage_id` that was retrieved for that request. The verifier rejects anything else. Fabricated citations must stay at zero.
2. **No student data, no PII, no real teacher artifacts.** Names and schools are stripped before logging or calling the model. The app never stores student names, scores, or assessment results.
3. **Advisory only.** Every output carries a persistent disclaimer and a "content last updated" date. The app never rates or evaluates the teacher.
4. **Only licensed sources.** A source enters the corpus only after the license checklist is approved (copy/store, AI use, excerpt display, redistribution, derivatives, attribution recorded, license snapshot archived). No web scraping; sources come from the ERIC, OpenAlex, Semantic Scholar and PubMed Central APIs with open-access filters. No LETRS or other proprietary PD content.
5. **Recency.** New peer-reviewed studies from roughly the last 10 years. A small allow-list of foundational documents (National Reading Panel 2000, IES practice guides) is kept regardless of age.
6. **Out of scope:** promotion/retention decisions, curriculum or product endorsements, teacher evaluation, classroom audio/video, integration with district systems.
7. **Accessibility.** WCAG 2.1 AA is the legal standard (ADA Title II) and is not optional.
8. **Cost.** No NAT Gateways, Bedrock Provisioned Throughput, OpenSearch Serverless, SageMaker endpoints, or anything always-on outside the approved stack below. Any command that creates or deletes AWS resources (`cdk deploy`, `cdk destroy`, etc.) needs a `cdk diff` and a monthly cost estimate, and explicit approval from the project owner, first.
9. **Secrets.** No keys or passwords in code, committed `.env` files, or logs. The repository is public (open source).

## AWS account
- The account is provided by Mississippi ITS through **Innovation Sandbox on AWS**. It is a leased sandbox with a budget cap and an end date; when either is reached the account can be frozen or wiped.
- So all code lives in GitHub, all infrastructure lives in CDK, and the database and corpus are backed up regularly. Nothing important exists only in AWS.
- Region: **us-east-1 (N. Virginia)** (ADR 0008). Claude is called through Bedrock cross-region inference profiles (`us.` model IDs). The Hub's boundary policy allows only two Claude models and no embedding model. Model IDs come from `config/models.yaml` (see `docs/architecture/BEDROCK_SWITCH.md` and `docs/OPEN_QUESTIONS.md` 15).
- Budgets and root-account security are managed by the Hub. Spend is checked weekly in Cost Explorer.

## Approved stack (one AWS account, us-east-1)
| Layer | Choice |
|---|---|
| Frontend | React + Vite + TypeScript + Tailwind; Radix primitives for accessible components; static build on S3 + CloudFront |
| API | Python 3.12, FastAPI, async, streaming responses; container on ECS Fargate behind an ALB (ADR 0008) |
| LLM | Claude on Amazon Bedrock via `boto3` Converse API. Only models allowed by the Hub's `StorefrontModelBoundary` policy. Model IDs come from `config/models.yaml`, never hard-coded. |
| Embeddings | Local `BAAI/bge-small-en-v1.5` (384 dims) via fastembed (ADR 0004). Model and dimensions come from `config/models.yaml`. Switching means a migration and re-embedding. |
| Database | Amazon RDS PostgreSQL (db.t4g.micro, 20 GB gp3, single-AZ for the PoC) + pgvector + tsvector hybrid search |
| Network | Fargate tasks in private subnets, RDS in isolated subnets. Bedrock and Secrets Manager are reached through VPC interface endpoints, not a NAT Gateway. |
| Auth | The app's own sign-in: invite-only accounts, scrypt passwords, lockout, RS256 tokens signed with a key held in Secrets Manager (ADR 0009). A Cognito user pool exists in the stack but is unused. |
| Safety | Bedrock Guardrails (PII + denied topics) + Microsoft Presidio pre-filter |
| Secrets | AWS Secrets Manager; KMS encryption at rest everywhere |
| IaC | AWS CDK (Python). Everything is in code so `cdk destroy` removes it all. |
| CI/CD | GitHub Actions; deploys via GitHub OIDC role (no long-lived AWS keys) |
| Observability | CloudWatch logs with 30-day retention; CloudTrail on |
| PDF parsing | PyMuPDF |
| Lesson-plan upload | PDF (PyMuPDF), DOCX (python-docx/mammoth), plain text |

## Data model
- `sources`: source_id, title, authors, year, doi/eric_id, url, pdf_url, license, license_snapshot_url, attribution, source_type (practice_guide | meta_analysis | study | foundational), topics[], grades[], approved_by, approved_at, version
- `passages`: passage_id (`src_0001_p012`), source_id, section, page, text (300–500 words), embedding, tsv, version
- `standards`: standard_id (`MS_ELA_RF_K_2`), state, grade, domain, description. Swappable per state.
- `myths`: myth_id, name, cue_patterns[], sor_correction, passage_ids[]
- `grapheme_scope`: ordered phonics scope and sequence used by the decodability checker
- `query_log`: id, ts, feature, redacted_question, retrieved passage_ids, answer, evidence_label, latency_ms, verifier_result, feedback. Under the Mississippi Public Records Act logs are records: no PII, defined retention.

## Answer format (same everywhere)
1. **Evidence label first** (plain words): Very sure / Fairly sure / Not sure yet / No research found. Rule-based, not model-guessed: 2+ practice guides or reviews agreeing = Very sure; 1 good study = Fairly sure; otherwise Not sure yet.
2. **Short answer**: 2–3 plain sentences (about 6th-grade reading level), with numbered citations.
3. **Try it in class**: up to 3 steps with minutes.
4. **Watch out for**: the relevant myth, if any.
5. **Sources panel**: title, year, type, the exact passage used, page.

"Research says" (cited) is visually separate from "Idea for your class" (a suggestion based on research, never presented as research). If no retrieval clears the threshold, the reply honestly says no research was found and offers what the app can help with. It never guesses.

## Quality gates (CI must pass before merge)
- Eval set (`evals/questions.yaml`, SME-reviewed K–3 questions including myth checks and no-research cases): fabricated citations = 0, quote match = 100%, no-research cases answered honestly, latency p95 < 8s.
- Unit tests for the decodability checker, verifier, evidence-label rules, and PII redaction.
- axe-core / Playwright accessibility checks: 0 serious or critical violations.
- Lint and type checks (ruff, mypy, eslint, tsc); dependency and secret scanning (Dependabot, gitleaks).

## Design system
- Fonts: **Lexend** (headings), **Atkinson Hyperlegible** (body); 17px base, line-height 1.5.
- Colors: bg `#F4F6FA`, surface `#FFFFFF`, ink `#15233A`, muted `#4A5872`, border `#D9DFEA`, primary `#1F4E8C` (hover `#163A69`), highlight `#F5C842`, notice bg `#FDF3D3` / text `#4A3700`.
- Targets at least 48px (64px in classroom/projector mode); one main action per screen, at most 3 choices; status is never shown by color alone.
- Settings: text size, high contrast, reduced motion, read-aloud, English/Spanish (Spanish later).
- No emoji icons; stroke SVG icons with text labels; real `<button>`, `<a>` and `<label>` elements.
- Wireframes live in `docs/design/`. Where they conflict with these rules, the rules win. Branding (name, logo, colors) is owned by the design lead.
