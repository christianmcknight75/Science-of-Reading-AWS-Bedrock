# What changed — 2026-12-02

Plain-language summary of what this branch adds on top of the overnight work from 2026-12-01.

---

## Answers show progress while they load

Before, the screen went blank for 7-11 seconds while the answer was being built.  Now you see four
stages in order: "Reading your question", "Searching the research library", "Writing the answer",
and "Checking every claim against its source."  Each one lights up as the work moves forward.
Reduced-motion setting is respected — the spinner stops but the text still appears.

The answer stream goes through a new `/api/ask-stream` endpoint that sends progress events using
Server-Sent Events (SSE).  The final answer is returned over the same stream.

---

## Errors are plain English

Three error cases now give a helpful message instead of a technical one:

- **AWS credentials expired** → "Reading Helper can't reach its AI service right now. Try again in
  a moment." (The real reason — `ExpiredTokenException` — still appears in the server log.)
- **Answer took too long** (90 seconds) → "That took too long. Try again."
- **No internet in the browser** → A calm yellow banner at the top of the page.  Your typed
  question is not lost.

---

## Loading skeletons instead of blank areas

While data loads on the Home, My classes, and Lesson plans pages, placeholder shapes pulse in place
of the content.  This stops layout from jumping when the data arrives.

---

## Empty states with one clear action

The My classes page now shows "No classes yet. Add your first class." with a button when there are
no classes, instead of an empty list.

---

## Claims read as a paragraph

On the answer page, the research claims now flow as a connected paragraph rather than a bulleted
list.  Each claim still has its numbered citation button.

---

## Sources panel: shorter credits

For sources that require exact quotes (CC BY-NC-ND licensed papers), the attribution line in the
sources panel is now concise — just the author, year, and licence abbreviation.

---

## Warmer generation prompt

The prompt that tells the model how to write claims now says "as if explaining to a trusted
colleague."  The step descriptions now ask for specific action verbs ("Write the word on the
board", "Give each child a sound card") instead of vague instructions.

---

## Content wording cleaned up

Every screen now says "class" (never "group") and "sample content" (not "example mode").
The word "class" is used consistently everywhere a teacher sees it.

---

## Health check shows library size and models

`GET /health` now returns the number of passages in the library and the configured model names, so
`make start` can print them in the status line.  No AWS calls are made by `/health`.

`make start` now shows the library size, model, cap, and estimated daily spend in the terminal.

---

## CDK infrastructure (ready to deploy, not yet deployed)

`infra/` is a new CDK Python stack that creates the full production environment:
VPC (no NAT Gateway), RDS PostgreSQL 16, App Runner for the API, S3 + CloudFront for the
website, Cognito for teacher accounts, and Secrets Manager for secrets.  `cdk synth` passes.
Step-by-step deploy instructions are in `infra/README.md`.  Estimated cost: ~$120/month.

---

## A logo and app icons

Reading Helper now has a logo: Wren holding an open book. It shows in the browser tab, on a phone's
home screen when the site is added, in the sidebar and on the sign-in screens. Two other options are
in `docs/design/logo/preview.html` if you prefer one of them.

---

## Home says hello

Home greets the teacher by first name and names the next topic for the class they are working with.

---

## Fixes found while finishing

- Loading placeholders were not valid for screen readers. Now each is a labelled status region.
- The answer stream is now tested with the stand-in model, so a streaming bug can no longer hide.
- Several older end-to-end tests still expected the old bulleted answer layout and old loading text.
  They now match the current screens.

---

## Needs Viktoriia

- **Choose the logo** (see above).
- **Live model checks are not built yet.** `make live-check` and `make live-eval` do not exist.
  After `aws sso login --profile sor-dev`, ask for them to be built and run.
- **Enable spending alerts** in AWS Budgets (steps in `docs/NEXT_TASK.md`).
- **Deploy the CDK stack** when ready for a real URL — follow `infra/README.md`.
