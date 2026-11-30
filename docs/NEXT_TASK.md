# Next task (resume point)

**Part A (backend) of the 2026-11-29 brief is finished** on `viktoriia/lesson-planner`: classes (+ support-count rule), grades config, settings, set-up progress, your activity, school templates, check-mine, class activities, reading behaviors, My learning, five new sources. See DECISIONS 2026-11-29 and docs/API_CONTRACT.md (last section).

**Part B (frontend)** is on `viktoriia/sky-redesign` (worktree `sor-frontend/`): build from the teammate wireframes in `sor-frontend/docs/design/teammate/`. Order: merge the backend branch in, types + mock + real client, tokens/Wren colour, shell + sidebar (one "My learning" item), sign-in/request access/onboarding, home, answer, plan, activity + class board, behaviors, My classes, My learning tabs, Your activity, then screenshots, axe, e2e, DESIGN_RULES.

Waiting on Viktoriia (2026-11-30): approve the sources waiting in the admin queue, then ask for `sor-ingest process --embedder local` and `embed --embedder local` again. Waiting: src_0138 (REL Central), src_0121 (REL PLC), src_0124 (Put Reading First), src_0130 (NSW), src_0136 and src_0137 (Wiley; open the pages first, OPEN_QUESTIONS 41), src_0139 (IES writing 2012), src_0140 (IES English learners 2007), src_0096 (quote-only), and src_0083 (quote-only, re-open it first: it is still `rejected` from the old hold). Also: src_0084 is approved but needs its PDF saved as `data/local/pdfs/src_0084.pdf` and its attribution text fixed (OPEN_QUESTIONS 42). Tell Aidan about the source decisions (DECISIONS 2026-11-29).

Rules: fake model only (`LLM_MODE=fake`), no AWS calls, never merge to main, no force-push, no AI attribution in commits or PR text. Leave `viktoriia/source-search` alone.
