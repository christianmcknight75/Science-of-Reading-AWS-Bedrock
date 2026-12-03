# Presenting Reading Helper

A 5-minute walk-through for the Mississippi Department of Education.

---

## Live site

**URL:** https://d12rxn8059bnnt.cloudfront.net  (operations: [Runbook](RUNBOOK.md))

Present from the live site. It is HTTPS only and needs no setup on your computer.

Before you present:
1. Sign in with your administrator account. If you are using a temporary password, you will be asked to choose a
   new one first (12 or more characters). Do this before the audience arrives.
2. Open Settings and check your name, district, and the voice you want for "Listen to this answer".
3. Ask one question yourself so the first request of the session is not the slow one (the first answer after a quiet
   period can take around 20 seconds while the service warms up; later answers are faster).
4. Sign out when you finish, especially on a shared computer.

Forgot the password? An administrator can set a temporary one (see the Runbook, "Set or reset a password").

## If the live site is not available (backup)

Run it on your own computer instead:

**Stand-in model (no AWS needed, for practice runs):** `make start-practice`, then wait for "Reading Helper is running:
http://localhost:5173".

**Real models (Bedrock):** `aws sso login --profile sor-dev`, then `make start`.

Make a local administrator with `python -m app.users create-admin` (see `README.md`).

---

## 1 — Home and the guided picker (45 s)

> "Teachers land here every morning. The two big buttons let them either ask a question or build a lesson plan. Reading Helper was designed for K-3 teachers in Mississippi who may not have a research background — so we keep things plain."

Click **Ask a question**. Point to the grade picker and the text field.

---

## 2 — Question with citations (90 s)

Type:
> **How do I teach the sh digraph to first graders?**

Select grade **1**, press **Enter**.

Point out the **live progress**: "Reading your question → Searching the research library → Writing
the answer → Checking every claim against its source." Each stage lights up as the pipeline runs.

Then, once the answer appears:
- The **evidence label** ("Very sure" / "Fairly sure") — it is rule-based, not guessed by the model.
- The **numbered citations** in the answer. Click one to jump to the source panel.
- The **"Idea for your class"** steps — clearly labelled as suggestions, not research.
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
1. Check `.run/api.log` for error messages.
2. If Bedrock is timing out, restart with the stand-in model:
   - `make stop`
   - `make start-practice`
   - Tell the audience: "While we wait for the cloud connection, this is the same interface with stand-in answers."

**Web app does not load:**
1. Check `.run/web.log`.
2. Try `npm run dev -- --port 5173` manually from the `web/` directory.

**Sign-in fails:** check the email and password of your own account. An administrator can approve
a new person under Admin > Access requests.

**The natural voice is silent:** "Listen to this answer" falls back to the best voice your browser
has. In practice mode the natural voice is always off.

**Stop everything:** `make stop`

---

## After the presentation

```
make stop
```

No AWS resources are created or modified by `make start`; it only calls Bedrock (answers) and
Polly (the natural voice) with the Hub-approved account.
