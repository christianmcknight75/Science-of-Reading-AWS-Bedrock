# Team update — 2026-12-01

For Kritika, Aidan, and anyone who wasn't in the code last night. Plain words only.

---

## What the app can do right now

Teachers can:
- Ask a research question ("How do I teach the sh digraph?") and get a plain-language answer with numbered citations, an evidence label, and suggested classroom steps.
- Build a lesson plan from one of four templates (or from their own uploaded .docx), have it checked against a research checklist, export it as Word, and save it to a class.
- Use "Make a story" to generate a decodable text limited to the sounds they have taught.
- Check a lesson plan they already wrote ("Check what I wrote") and see which sentences match the library and which don't.
- Browse the research library, their saved answers, and their own class activities.
- Run the "Class board" on a second screen during a lesson.

Admins can review and approve sources, manage teacher access, and approve access requests.

**What is not live yet:** real Bedrock model calls are not running in class (the SCP status in us-east-1 is unconfirmed — see OPEN_QUESTIONS 15). Everything is tested with a fake stand-in model. Practice runs use `make start-practice`.

---

## What was done last night (2026-12-01 overnight)

### Start it in one command
`make start` (real models, after `aws sso login --profile sor-dev`) or `make start-practice` (stand-in model, no AWS) starts the database, API and website in the background at http://localhost:5173; `make stop` stops them. Logs are in `.run/`. Sign in with a real account. See `docs/PRESENTING.md` for the five-minute walk-through.

### Eval gate fix
The automated test suite (the "eval") was not correctly catching the case where the app was supposed to say "no research found" but instead answered anyway. That is fixed. The eval now catches those cases.

### Norms gate (new feature)
If a teacher asks something like "How many words per minute should a third grader read?", the app now checks whether the library actually has a passage that states that specific number for that grade. If not, it says "no research found" instead of giving a vague answer from general fluency text. This is on by default and can be toggled with a config flag.

### Quote-only paraphrase retry
Some sources (CC BY-NC-ND) must be quoted word-for-word. If the model summarised them instead of quoting them, the verifier used to silently drop those claims. Now the app retries the generation once with a stricter instruction. If the retry still fails, the answer is returned without those claims rather than failing entirely.

### English-learner retrieval fix
Searching "How do I support English learners during phonics lessons?" was not finding the two IES English-learner guides in the library (the 2014 and 2007 guides). The root cause was that the search engine was not treating "English learner", "ELL", and "English language learner" as the same thing. Fixed. Four new test questions added for English-learner topics.

### Teacher template mapping
Teachers can now upload their own lesson plan template (.docx), and the app will map its headings onto the built-in template sections. The plan is drafted in the teacher's own heading order, with their own heading text. No section is dropped — anything that doesn't match a built-in section becomes a blank entry at the bottom. This closes OPEN_QUESTIONS #40.

### Daily model-call cap (reliability)
The daily limit on model calls was counted per server process, so it reset every time the server restarted. It is now stored in the database, so the limit survives restarts and will work correctly when the server is running on AWS App Runner.

### Real-mode e2e rate-limit fix
The automated browser tests were failing with "too many requests" errors because the default rate limit (6 per minute) is too low for a full test run. A new `make e2e-real` target automatically sets the limit to 60 per minute for the test run.

### Accessibility
The app now passes 209 accessibility checks (axe tool, 0 serious or critical issues) at both phone size (390 px) and desktop size (1280 px). Keyboard-only use was checked for the main flows: asking a question, building a lesson plan, and the admin approval form.

### SME content notes
Three phonics-accuracy issues were found in the app's data files and logged in OPEN_QUESTIONS #46 for Kritika to review. Nothing was changed — these are notes for her.

---

## What is waiting on someone

| What | Who | Where |
|---|---|---|
| Confirm Haiku 5.5 is not enabled in us-east-1, or ask Hub to enable it | Viktoriia → Hub | OPEN_QUESTIONS #15 |
| Confirm Sonnet 4.5 foundation-model retirement date with Hub | Viktoriia → Hub | OPEN_QUESTIONS #15 |
| Phonics content review: grapheme_scope.json missing ea/er/ir/ur; behaviors.yaml attention entries; grade_topics mismatch | Kritika | OPEN_QUESTIONS #46 |
| SME pass on the 15 new eval questions (english-learner + new sources) | Kritika | `evals/questions.yaml`, source: `claude-draft` |
| Mississippi K-3 ELA standards file | Viktoriia / MDE | OPEN_QUESTIONS #3 |
| Tell Aidan about quote-only and government-works decisions (src_0083, 0084, 0096 and three government guides) | Viktoriia → Aidan | OPEN_QUESTIONS #9, #10 |
| Confirm Haiku 4.5 is the intended claim-check model for now | Viktoriia | OPEN_QUESTIONS #15 |

---

## How to run the app today

```
# No AWS needed — stand-in model, all features:
make start-practice
# Open http://localhost:5173 — sign in with your own account

# Tests and lint:
make test
make lint
cd web && npm run build   # check frontend builds
```

Full instructions: `README.md`. Presenting: `docs/PRESENTING.md`.
