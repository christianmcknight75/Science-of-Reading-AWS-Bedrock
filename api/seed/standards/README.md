# Mississippi College- and Career-Readiness (CCR) ELA standards, K-3

**Status: waiting for `docs/OPEN_QUESTIONS.md` #3.** `ms_ccr_ela_k3.csv` is empty on purpose (header only).
Standard text must be copied from the official Mississippi Department of Education file. It is never typed
from memory, and the model never writes it.

Columns (the existing `standards` table; the names are the same for every state, so the file can be swapped):

| Column | Meaning | Example (shape only) |
|---|---|---|
| `standard_id` | The code teachers know | `RF.1.3` |
| `state` | Two-letter state | `MS` |
| `grade` | `K`, `1`, `2` or `3` | `1` |
| `domain` | The strand | `Reading: Foundational Skills` |
| `description` | The official wording, copied exactly | |

Load it (safe to re-run, rows are upserted by `standard_id`):

    cd api && uv run python -m app.seed standards seed/standards/ms_ccr_ela_k3.csv

Until the file is loaded, teachers can type any standard code as free text. Once it is loaded, a code that matches
a row shows the official wording in the lesson plan, and `GET /api/standards?grade=1` lists the grade's standards.
