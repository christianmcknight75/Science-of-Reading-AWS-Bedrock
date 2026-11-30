# Lesson plan templates

One YAML file per template. The loader is `api/app/lesson_templates.py`; the Word export is `api/app/plan_export.py`.

Each template has `id`, `name`, `description`, `export` (which Word layout to use) and an ordered `sections` list.
Each section has:

| Field | Meaning |
|---|---|
| `id` | Stable key (stored with the plan; never rename after release) |
| `heading` | Heading shown to the teacher and used in the Word export |
| `help` | One or two plain sentences telling the teacher what goes here |
| `type` | `short_text`, `long_text`, `list`, `objective` (condition, behavior, criterion) or `standards` |
| `minutes` | Optional suggested minutes for timed steps |
| `group` | Optional band heading that starts a new block (BDA export) |
| `layout` | `half` puts this section beside the next `half` section (BDA "Materials / Technology") |
| `role` | Optional tags the rule-based checklist reads: `objective`, `standard`, `model`, `guided`, `independent`, `formative`, `early_finishers` |
| `research_slot` | `true` = a verified, cited research note may sit above this section |

The BDA and gradual-release layouts follow the two reference templates in `docs/reference/lesson_templates/`
(kept locally, not in the repo). No sample text from those files is copied; only headings and prompts.
