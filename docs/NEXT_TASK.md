# Next task (resume point)

**Part A (backend) is finished** on branch `viktoriia/lesson-planner` (from `main`): templates, group folders, grade topics, router refusals,
lesson plan draft/storage/checklist/Word export, standards structure, 92-question eval set with calibration, library topics, model settings,
BEDROCK_SWITCH.md, parked entry (OPEN_QUESTIONS 32). 265 API tests pass; ruff, mypy, `make eval` green.

Next: push the branch, open the draft PR "Lesson planner and group folders (backend)" into `main`, then Part B in `sor-frontend/`
(new branch `viktoriia/sky-redesign` from `viktoriia/frontend`). Frontend needs the new endpoints in `docs/API_CONTRACT.md`.

Rules: fake model only (`LLM_MODE=fake`), no AWS calls, never merge to main, no force-push, no AI attribution in commits or PR text.
Leave `viktoriia/source-search` alone. PR #5 is closed (its base could not be changed).
