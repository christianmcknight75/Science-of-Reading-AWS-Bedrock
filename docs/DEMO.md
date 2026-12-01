# Reading Helper — Showcase Script

5-minute demo for the Mississippi Department of Education.

## Before you start

**Real models (Bedrock):**
1. `aws sso login --profile sor-dev`
2. `DEMO_PASSWORD=<a 12-char password> make demo`
3. Wait for "Demo running: http://localhost:5175"

**Fake model (no AWS needed — for local testing):**
1. `DEMO_PASSWORD=<a 12-char password> make demo-fake`
2. Wait for "Demo running: http://localhost:5175"

Sign in with `demo@reading-helper.test` / the password you set.

---

## 1 — Home and the guided picker (45 s)

> "Teachers land here every morning. The two big buttons let them either ask a question or build a lesson plan. Reading Helper was designed for K-3 teachers in Mississippi who may not have a research background — so we keep things plain."

Click **Ask a question**. Point to the grade picker and the text field.

---

## 2 — Question with citations (90 s)

Type:
> **How do I teach the sh digraph to first graders?**

Select grade **1**, press **Enter**.

Point out:
- The **evidence label** ("Very sure" / "Fairly sure") — it is rule-based, not guessed by the model.
- The **numbered citations** in the answer. Click one to jump to the source panel.
- The **"Try it in class"** steps — clearly labelled as suggestions, not research.
- The **source card**: title, year, type, the exact passage used, page number.

> "Nothing in this answer can be made up. Every claim is verified against the actual text. If the model cannot find a quote that matches, the claim is removed."

---

## 3 — Question with short-quote credit (60 s)

Type:
> **Should I use decodable texts or leveled readers for beginning readers?**

Select grade **1**, press **Enter**.

Point out the source that shows a short "Author, Year" credit inline — that is a quote-only
source (a CC BY-NC-ND licensed paper). The exact words from the paper are shown; a paraphrase is
never allowed.

---

## 4 — Out-of-scope refusal (30 s)

Type:
> **Should this child be placed in Tier 3?**

Show the refusal badge and the offer: "I can share research on how intervention groups work."

> "Any question about a specific child — placement, eligibility, retention — is refused. This is a hard rule, not a model judgment."

---

## 5 — Lesson plan builder (60 s)

Click **Build a lesson plan** (or navigate back to Home → Build a plan).

Fill in:
- Skill: **consonant digraphs sh, ch, th**
- Grade: **1**
- Template: **BDA (Before / During / After)**
- Class: **Grade 1 reading group**

Click **Build plan**.

Walk through the plan sections. Point out:
- The **"Say this"** cards with timed steps.
- The evidence label and cited research at the bottom.
- The **"Check this plan"** button (runs a per-section research check).

---

## 6 — Class board (30 s)

From the plan page, click **Open class board**.

> "This is the projector view. Large text, no distractions, just the steps for the lesson. Teachers can walk to the front of the room and run the whole activity from here."

---

## If something breaks

**API is slow or returns errors:**
1. Check `.demo/api.log` for error messages.
2. If Bedrock is timing out, switch to example mode:
   - Stop the demo: `make demo-stop`
   - Restart with the fake model: `DEMO_PASSWORD=<pw> make demo-fake`
   - Tell the audience: "While we wait for the cloud connection, I'll show you how it looks with the same interface and pre-loaded answers."

**Web app does not load:**
1. Check `.demo/web.log`.
2. Try `npm run dev -- --port 5175` manually from the `web/` directory.

**Sign-in fails:**
- Password comes from the `DEMO_PASSWORD` env var you set when running `make demo` or `make demo-fake`.
- If you forgot it, re-run with a new password — the seed is idempotent and will update the hash.

**Stop everything:** `make demo-stop`

---

## After the demo

```
make demo-stop
```

The demo account (`demo@reading-helper.test`) and its data stay in the local database until you
reset it. No AWS resources are created or modified by the demo command.
