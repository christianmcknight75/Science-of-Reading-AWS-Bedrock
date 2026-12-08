# ADR 0006: Group folders and lesson plans

Status: accepted (2026-11-28, Viktoriia's brief). Details and numbers: `docs/decisions/DECISIONS.md` 2026-11-28.

## Context
Teachers asked to keep work by group and to turn research into a lesson plan they can edit, check and hand in as a Word file.
Rules that shaped it: no student data (project rule 2), no source no claim (1), advisory only (3), no model for anything rule-based.

## Decision
- **Groups describe sets of kids.** A group has a name, grade, colour, focus skills, skill statuses and items with an outcome.
  Every free-text field passes redaction; text that looks like a name is refused (422). Ownership is by the signed-in account; another teacher's id is a 404.
- **The server is the only writer of research.** A drafted plan is stored as a draft; clients may edit suggestion text but never research steps,
  and saved answers must match the library word for word. A plan step is `research` only when it is a verified, cited claim.
- **Rules, not models, wherever possible:** `/next`, the lesson design checklist, the router refusals, standards display and the Word export call no model.
- **Templates are data** (`config/lesson_templates/*.yaml`): adding one is a file, and the export layout is chosen by the template's `export` field.
- **Standards are never typed from memory.** The table and loader exist; the file is empty until the state file arrives.

## Consequences
- A plan needs a research-backed draft: with no research found there is no plan (honest 503), not a guess.
- Retention of teachers' groups and plans is an open policy question (OPEN_QUESTIONS 29).
