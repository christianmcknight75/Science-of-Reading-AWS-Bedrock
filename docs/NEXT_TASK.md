# Next task (resume point)

**Part A (backend) of the 2026-11-29 brief is finished** on `viktoriia/lesson-planner`: classes (+ support-count rule), grades config, settings, set-up progress, your activity, school templates, check-mine, class activities, reading behaviors, My learning, five new sources. See DECISIONS 2026-11-29 and docs/API_CONTRACT.md (last section).

**Part B (frontend)** is on `viktoriia/sky-redesign` (worktree `sor-frontend/`): build from the teammate wireframes in `sor-frontend/docs/design/teammate/`. Order: merge the backend branch in, types + mock + real client, tokens/Wren colour, shell + sidebar (one "My learning" item), sign-in/request access/onboarding, home, answer, plan, activity + class board, behaviors, My classes, My learning tabs, Your activity, then screenshots, axe, e2e, DESIGN_RULES.

Sources (2026-11-30): all waiting sources were approved. `process` and `embed` (run from the repo root, or with `SOR_PDF_DIR` set, because the PDF folder is relative to where you run it) added src_0083 (23 passages), src_0084 (22), src_0124 (55), src_0138 (2), src_0139 (109), src_0140 (72). Approved but with no passages yet: src_0096 (download blocked, HTTP 403: save the PDF as `data/local/pdfs/src_0096.pdf`), src_0121 and src_0130 (no PDF link: save the PDFs), src_0136 and src_0137 (Wiley, OPEN_QUESTIONS 41). Tell Aidan about the source decisions (DECISIONS 2026-11-29).

Rules: fake model only (`LLM_MODE=fake`), no AWS calls, never merge to main, no force-push, no AI attribution in commits or PR text. Leave `viktoriia/source-search` alone.


## Frontend status (2026-11-29)
Part B screens are built in mock and real mode: sign-in, request access, set-up, home picker, answer extras, lesson plans hub (school template, Check what I wrote), class activities, class board (setup, teacher view, board), reading behaviors, My classes, My learning (3 URLs), Your activity. Not done: "Say this" cards inside a drafted plan, a sections jump list on the plan page, real-mode Playwright run of the new screens (the real-mode config needs the API running with the fake model).
