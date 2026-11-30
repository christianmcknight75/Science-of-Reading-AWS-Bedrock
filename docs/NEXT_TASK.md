# Next task (resume point)

**Part A (backend) of the 2026-11-29 brief is finished** on `viktoriia/lesson-planner`: classes (+ support-count rule), grades config, settings, set-up progress, your activity, school templates, check-mine, class activities, reading behaviors, My learning, five new sources. See DECISIONS 2026-11-29 and docs/API_CONTRACT.md (last section).

**Part B (frontend)** is on `viktoriia/sky-redesign` (worktree `sor-frontend/`): build from the teammate wireframes in `sor-frontend/docs/design/teammate/`. Order: merge the backend branch in, types + mock + real client, tokens/Wren colour, shell + sidebar (one "My learning" item), sign-in/request access/onboarding, home, answer, plan, activity + class board, behaviors, My classes, My learning tabs, Your activity, then screenshots, axe, e2e, DESIGN_RULES.

Waiting on Viktoriia: approve the REL Central source (src_0138) in the admin queue, then run `sor-ingest process --embedder local` and `embed --embedder local`; open the two Wiley pages (OPEN_QUESTIONS 41).

Rules: fake model only (`LLM_MODE=fake`), no AWS calls, never merge to main, no force-push, no AI attribution in commits or PR text. Leave `viktoriia/source-search` alone.
