# Reading Helper API contract

Single source of truth for every endpoint the teacher app calls. Code that disagrees with this file is a bug in the code or in this file: fix one of them in the same PR. Types are TypeScript for the frontend; the server models are in `api/app/schemas.py`, `api/app/features.py` and `api/app/accounts.py`.

Status of the Phase 4 endpoints: **built against a fake model client, never run against a real model** (both allowed Claude models are blocked by the org SCP, see `docs/OPEN_QUESTIONS.md` 15). Everything is behind the `QA_ENABLED` kill switch, which is **off by default**.

## Rules every endpoint follows
- **Auth:** `Authorization: Bearer <access token>` on everything except `/health`, `POST /api/auth/request-access`, `POST /api/auth/sign-in`, `POST /api/auth/accept-invite` and the dev issuer's JWKS. The current `web/src/api/client.ts` sends no Authorization header; it must add one.
- **Errors:** always `{"detail": "<teacher-ready sentence>"}` with an HTTP status (client already reads `detail`). `401` not signed in, `403` not allowed, `404` unknown id, `422` bad input (detail is a plain sentence, not a validation list), `429` too many requests (including sign-in), `503` switched off or the answer could not be fully supported.
- **No source, no claim:** every statement under "research says" cites passages that were retrieved for that request. Server checks: cited ids were retrieved, each claim's quote appears verbatim in a cited passage, a claim check says the passage supports it. Failing claims are removed; if too little remains the endpoint returns `503` with an honest sentence. Fields documented as *idea* are our suggestions and are never presented as research.
- **Evidence label** is computed by code (`api/app/evidence.py`), never by the model.
- **Every feature response carries** `disclaimer` (string, always shown), `content_last_updated` (ISO date or null) and `query_id` (number or null; pass it to `/api/feedback`).
- **No student data.** No names, scores or assessment results are accepted or stored. Free text is redacted (Presidio) before it is logged or sent to a model. Group labels, mistakes and stories never leave the teacher's device except as the minimal request below.
- **Logging:** `query_log` stores redacted text only (Public Records Act). Mistake pairs are not logged, only their count and the pattern found.

## Shared types
```ts
type EvidenceLabel = "Very sure" | "Fairly sure" | "Not sure yet" | "No research found";
type Grade = "K" | "1" | "2" | "3";
type Skill = "hear-sounds" | "blend" | "digraphs" | "tricky-words";

interface ResearchClaim { text: string; citations: number[];          // numbers refer to sources[].n
  quote_only?: boolean }  // true: text is the source's exact words in quotation marks + its credit; show as is, never reword
interface SourceOut { n: number; passage_id: string; title: string; year: number | null;
  source_type: string; section: string | null; page: string | null;  // page label (stored, no longer shown)
  url: string | null;  // original publication (DOI or official publisher page)
  passage_text: string; quote: string | null;                        // quote is always inside passage_text
  quote_only?: boolean; attribution?: string | null }                // CC BY-NC-ND source: credit to print with its quotation
interface StepOut { text: string; minutes: number }
interface Meta { disclaimer: string; content_last_updated: string | null; query_id: number | null }
```

## Q&A (built)
`POST /api/ask` body `{question: string (1-1000), grade?: Grade}` -> `AnswerResponse` (`api/app/schemas.py`; unchanged). `kind` is `answer | no_research | insufficient | out_of_scope | unavailable`. **Change vs the frontend's types:** `query_id` was added to `AnswerResponse`.

## Group plan
Every response below that has `evidence_label` also has `mixed: boolean` (**added**: true when cited evidence disagrees; the label is then capped at "Not sure yet" and the app should say the research is mixed).

`POST /api/group-plan` body `{focus: Skill, sounds: string[] (0-12 items, each 1-4 letters, "a_e" allowed), grade?: Grade}`

```ts
interface PlanStep { title: string; minutes: number; body: string;
  words?: string[];   // practice words: every one passed the decodability checker (or is a listed heart word for "tricky-words")
  sounds?: string[]; story?: string[]; tip?: string; alt?: { title: string; body: string } }
interface GroupPlan extends Meta { minutes: number;        // sum of steps
  why: string;                                             // the first verified research claim, cited
  evidence_label: EvidenceLabel; research_says: ResearchClaim[]; steps: PlanStep[]; // steps are IDEAS
  sources: SourceOut[] }
```
Groups themselves (label, size) stay on the teacher's device; the server never receives them.

## Story ("Make a story")
`POST /api/story` body `{sounds: string[] (1-12), about?: string (<= 60 chars, redacted), variant?: number (0-9), heart_words?: string[] (<= 20)}`. `heart_words` replaces the default list when sent (an empty list means no heart words); when omitted the draft default list (`api/seed/heart_words.json`) is used.

```ts
interface WordCheck { word: string; status: "decodable" | "heart_word" | "not_decodable" | "unknown";
  decodable: boolean;        // true ONLY for status "decodable"; a heart word is allowed but never labelled decodable
  reason: string; graphemes: string[]; needs: string[] }
interface Story extends Meta { title: string; words: string[];    // reading order
  checks: WordCheck[];       // same length and order as words
  all_decodable: boolean;    // every word is decodable or a listed heart word
  flagged: string[];         // words that are not_decodable or unknown
  evidence_label: EvidenceLabel; research_says: ResearchClaim[]; sources: SourceOut[] }
```
The server asks the model for a story, checks every word in plain code (CMU Pronouncing Dictionary + grapheme-phoneme rules + the taught sounds; no AI), and asks for a repair up to 2 times. If words still fail, the story is returned with `all_decodable: false` and the failing words in `flagged`; the app must highlight them and must not call the story decodable. **Changes vs the frontend's types:** `words` stays `string[]`; `checks`, `all_decodable`, `flagged`, `evidence_label`, `research_says` and `Meta` were added.

`POST /api/decodable/check` body `{sounds: string[], words: string[] (<= 200), heart_words?: string[]}` -> `{checks: WordCheck[]}`. Used when a teacher edits or adds her own words.

## Why is a kid stuck?
`POST /api/stuck` body `{pairs: {word: string; said: string}[] (1-8)}`. `word` and `said` are letters only (an apostrophe allowed), at most 20 characters. Anything that looks like a name is refused with `422`.

```ts
interface MistakeResult extends Meta { kind: "match" | "no_match"; pattern: string; skill: string;
  try_it: StepOut | null;        // IDEA
  also_watch: string;            // IDEA
  evidence_label: EvidenceLabel; evidence_note: string;   // plain-words explanation of the label
  research_says: ResearchClaim[];                         // added: the cited basis
  sources: SourceOut[]; message: string }
```
Patterns come from code rules (`api/app/stuck.py`), a **draft** until the SME's error-pattern list arrives (open question 22). `no_match` returns an honest message and no research.

## My training
`GET /api/training/topics` -> `TrainingTopic[]`: `{id, title, summary, training_word, fits}` (draft topic list, `api/seed/training_topics.json`).
`GET /api/training/topics/{id}` -> `TrainingPlan` (`404` for an unknown id):
```ts
interface TrainingPlan extends Meta { topic: TrainingTopic;
  remember: { sentence: string; sounds: { letter: string; hint: string }[]; tip: string }; // sentence = first verified claim (cited)
  evidence_label: EvidenceLabel; research_says: ResearchClaim[];
  idea: { title: string; minutes: number; steps: string[]; need: string };        // IDEAS from here down
  short_idea: { title: string; minutes: number; steps: string[]; need: string };
  if_stuck: string; if_easy: string; for_english_learners: string; sources: SourceOut[] }
```
**Change:** `Meta` added; `remember.sounds`/`tip`, `idea`, `short_idea`, `if_stuck`, `if_easy` and `for_english_learners` are ideas, not research, and the app should show them under "Idea for your class".

## 1-minute refresher
`GET /api/refresher/today` -> `Refresher`:
```ts
interface Refresher extends Meta { day: number;       // 1-5, repeats
  statement: string; is_true: boolean; explanation: string; citations: number[]; // explanation is a verified, cited claim
  sources: SourceOut[]; skills: string[];
  picked: { minutes: number; kind: string; title: string; you_get: string }[] }   // static, from the topic
```
`is_true` is always `true` for now: statements are the verified claim itself. False statements need myths with SME-approved passage links (open question 19). **Open:** I did not know what `picked` is for; it is served from static topic data.

## Feedback
`POST /api/feedback` body `{rating: "worked" | "so-so" | "stuck", query_id?: number}` -> `204`. Stored on the `query_log` row (or as its own row without a question when `query_id` is missing or unknown). **Change:** `query_id` added.

## Accounts (closed access, no public sign-up)
Tables: `users` (name, school email, district, role teacher|admin, status active|disabled), `access_requests` (pending|approved|denied) and `access_audit` (every status change: who, when, from, to, reason; a database trigger refuses a status change without actor and reason, like `source_audit`).

Tokens are JWTs (signed by the app's own issuer, verified the way Cognito tokens would be): RS256 only, signature from the issuer's JWKS (by `kid`), `iss` must equal the configured issuer, `client_id` (access token) or `aud` (id token) must equal the app client, `token_use: access`, `exp` required, `jti` not revoked. Claims: `sub`, `username` (email), `cognito:groups` (`["admin"]` for admins), `jti`, `iat`, `exp`. For now the **local dev issuer** signs them (`AUTH_MODE=local`; key generated under `data/local/`, JWKS at `/dev-issuer/.well-known/jwks.json`). In Phase 5 only the issuer, client id and JWKS URL settings change to Cognito's; `/api/auth/sign-in`, `accept-invite` and `sign-out` are replaced by Cognito's hosted flows. Access tokens last 60 minutes; there is no refresh token yet.

| Endpoint | Body -> response |
|---|---|
| `POST /api/auth/request-access` (public, 3 per hour per address) | `{name, email, district, job_role?}` -> `202 {message}`. `job_role` is optional free text up to 60 characters ("Reading coach"); it is information for the reviewing admin, not a permission. The same answer whether or not the email is known, so it cannot be used to find out who has an account. A second pending request from the same email is ignored. |
| `GET /api/admin/access-requests?status=pending` (admin) | -> `AccessRequest[]` `{request_id, name, email, district, job_role, status, requested_at, decided_by, decided_at, decision_reason}` |
| `POST /api/admin/access-requests/{id}/approve` (admin) | `{role?: "teacher" \| "admin", reason?}` -> `{user_id, invite_code}`. Creates the user (status `active`, no password yet). The one-time `invite_code` (valid 24 h, stored only as a hash) is shown to the admin once; in production it is emailed by Cognito instead. |
| `POST /api/admin/access-requests/{id}/deny` (admin) | `{reason}` (required) -> `204` |
| `POST /api/auth/accept-invite` (public) | `{email, invite_code, password (>= 12 chars)}` -> same as sign-in. Sets the password (scrypt hash, per-user salt). **Added; not in the original list.** |
| `POST /api/auth/sign-in` (public, rate limited) | `{email, password}` -> `{access_token, token_type: "Bearer", expires_in: 3600, user: Me}`. 5 failures per 15 minutes per email and per address, then `429`. The same `401` message for a wrong password, an unknown email and a disabled user. |
| `POST /api/auth/sign-out` | -> `204`. Revokes the token's `jti`. |
| `GET /api/auth/me` | -> `Me` `{user_id, name, email, district, role, status}` |

Bootstrap: the first admin is created from the command line (`uv run python -m app.users create-admin --email ... --name ... --district ...`, password typed at a prompt), never by an endpoint.

## Open items
See `docs/OPEN_QUESTIONS.md` 20-26.

## Where the model is involved (so the frontend knows what can vary)
`group-plan`, `story`, `stuck`, `training/topics/{id}`, `refresher/today` and `ask` call the model through the same guarded path (kill switch, rate limit, retrieval, verifier). `decodable/check`, `training/topics`, `feedback` and the account endpoints never call a model and keep working when the kill switch is off.

## Groups, lesson plans and saved items (added 2026-11-28; fake model only, never run live)
All of these need `Authorization: Bearer`. A teacher sees only their own rows (another teacher's id is `404`). Every free-text field is redacted and name-checked: text that looks like it holds a name is refused with `422` and `detail` "Please leave out names of children, schools and people. Describe the group instead, for example 'Tier 2 group'." No endpoint accepts or stores anything about an individual child. CORS allows `GET, POST, PUT, DELETE`.

```ts
type Color = "sky" | "coral" | "butter" | "mint" | "violet" | "navy";
type Outcome = "worked" | "so_so" | "not_yet";
type SkillStatus = "taught" | "in_progress" | "not_yet";
type ItemType = "lesson_plan" | "story" | "answer";
interface Topic { id: string; name: string; area: string; graphemes: string[] }
interface Skill { skill_key: string; status: SkillStatus; updated_at: string }
interface Group { id: number; name: string; grade: Grade; color: Color; focus_skills: string[];
  skills: Skill[]; item_count: number; created_at: string; updated_at: string }
interface GroupItem { id: number; item_type: ItemType; item_id: number; title: string; used_on: string; outcome: Outcome | null; note: string | null }
interface GroupDetail extends Group { items: GroupItem[] }
```
| Endpoint | Body -> response |
|---|---|
| `GET /api/grades/{grade}/topics` | -> `{grade, label: "Typical topics", note, topics: Topic[]}` (typical, not the standards) |
| `GET /api/groups?grade=` / `POST /api/groups` | `{name (1-60), grade, color?, focus_skills?: string[] (<= 8)}` -> `Group[]` / `201 Group` (max 30 groups) |
| `GET /api/groups/{id}` / `PUT` / `DELETE` | -> `GroupDetail` / `Group` (same body as POST) / `204` |
| `POST /api/groups/{id}/items` | `{item_type, item_id, used_on?, outcome?, note? (<= 200)}` -> `201 GroupItem` (the item must be yours; a repeat updates nothing) |
| `PUT /api/groups/{id}/items/{item_id}` | `{outcome?, note?}` -> `GroupItem` |
| `PUT /api/groups/{id}/skills` | `{skills: [{skill_key, status}]}` (replaces the list) -> `Skill[]` |
| `GET /api/groups/{id}/next` | -> `{topic: Topic \| null, review: [{item_type, item_id, title, used_on}], reason}`. Rules only, no model. |
| `POST /api/saved-items` | `{kind: "story" \| "answer", title, payload}` -> `201 {id, kind, title, payload, created_at}`. The payload must be a `Story` or `AnswerResponse` whose sources match the library word for word, else `422`. |
| `GET /api/saved-items/{id}` | -> the same |
| `POST /api/story` | now also `group_id?`: with no `sounds` the sounds come from the group; the story is saved to the group and `saved_item_id` is returned. `sounds` may be empty only with a group that has taught sounds. |
| `GET /api/library/topics?q=` | -> up to 3 `{id, title, ask}` the library covers (for the "no research" screen), ranked by meaning when `q` is given |
| `GET /api/standards?grade=` | -> `{code, grade, strand, text}[]` (empty until the Mississippi file is loaded, OPEN_QUESTIONS 3) |

### Lesson plans
```ts
type Profile = "whole_class" | "tier2" | "tier3" | "iep" | "english_learners" | "advanced";
interface PlanRequest { template_id: string; grade?: Grade; skill?: string (<= 80); standard_code?: string (<= 30, free text);
  minutes?: number (5-90, default 20); materials?: string[]; profiles?: Profile[]; group_id?: number }
// With group_id: grade and focus skills come from the group; skill is optional (the group's next topic is used).
interface PlanSection { id: string; section_id: string | null; heading: string; kind: "research" | "suggestion";
  type: string; text: string; minutes: number | null; citations: number[];
  say_this: string | null } // say_this: a short script to say aloud, timed suggestion steps only; never research
interface Change { type: "accommodation" | "modification"; text: string; note: string | null } // modifications: "Check with the IEP team."
interface Adaptation { profile: Profile; label: string; note: string; changes: Change[] }
interface LessonPlan { id: number; template_id: string; template_name: string; title: string; grade: Grade; skill: string;
  standard_code: string | null; minutes: number; profiles: Profile[]; group_id: number | null; built_from: string; saved: boolean;
  sections: PlanSection[]; adaptations: Adaptation[]; evidence_label: EvidenceLabel; mixed: boolean;
  research_says: ResearchClaim[]; sources: SourceOut[]; disclaimer: string; content_last_updated: string | null; query_id: number | null;
  created_at: string; updated_at: string }
interface CheckItem { id: "objective" | "standard" | "release" | "formative" | "early_finishers"; label: string; status: "pass" | "warning" | "missing"; fix: string }
```
| Endpoint | Body -> response |
|---|---|
| `GET /api/lesson-templates` | -> `{id, name, description, sections: [{id, heading, help, type, minutes, group, layout, role, research_slot}]}[]` |
| `POST /api/lesson-plans/draft` | `PlanRequest` -> `LessonPlan` (a **draft**, `saved: false`). `422` bad input or out of scope; `503` when no research supports it. Behind the kill switch and rate limit. |
| `POST /api/lesson-plans/draft-stream` | Same authenticated request, quota, and verification as the JSON draft endpoint. Returns server-sent events with progress, then either the completed `LessonPlan` or an error. |
| `GET /api/lesson-plans?group_id=` | -> saved plans only: `{id, title, template_id, grade, skill, group_id, evidence_label, updated_at}[]` |
| `GET/PUT/DELETE /api/lesson-plans/{id}` | PUT `{title?, sections?: {sectionId: text}, saved?}`: only suggestion steps can be edited (research steps are server-written, `422` otherwise). `saved: true` keeps the plan and, when it has a group, adds it to the group's items. |
| `POST /api/lesson-plans/{id}/check` | -> `{items: CheckItem[], note, disclaimer}`. Rules only; works with the kill switch off. |
| `GET /api/lesson-plans/{id}/export.docx` | -> a Word file (footer "Draft made with Reading Helper. Review before use."). `bda`, `gradual_release`, otherwise a simple layout. |
Research steps (`kind: "research"`) are verified claims with `citations` (numbers into `sources`); each sits just before the step it supports, or first when `section_id` is null. Everything else is `suggestion` (our idea, never research).

## Classes, settings, activity, templates, activities, behaviors, My learning (added 2026-11-29; fake model only)
All need `Authorization: Bearer`; every free-text field is redacted and name-checked (`422`); a teacher sees only their own rows. Admin endpoints never return any of this.

```ts
interface Support { label: string; count: number | null; few: boolean }   // count is never 1 or 2; few = "a few"
// Class = Group plus: working_on (same list as focus_skills), schedule_label, readers (null if < 3), readers_few, supports[]
```
| Endpoint | Body -> response |
|---|---|
| `GET /api/grades` | -> `{enabled: ["K","1","2","3"]}` (config/grades.yaml; 4 and 5 hidden) |
| `/api/classes[...]` | Same as `/api/groups[...]` (kept, deprecated, for one release). Body adds `schedule_label?` (<= 40), `readers?` (0-60), `supports?: {label, count?}[]` (<= 8), `working_on?` (alias of `focus_skills`). `item_type` may be `activity`. |
| `GET/PUT /api/me/settings` | `{helper_name (<= 20), helper_color: midnight\|pine\|plum\|cinnamon\|cobalt, answer_style: straight\|explain\|kid_friendly, text_size, read_aloud, high_contrast, language: "en", voice_input}` -> same + `voice_available` (false while `VOICE_INPUT_ENABLED` is off: hide the controls), `helper_colors[{key,label,hex}]`, `suggested_names`, `answer_styles`. Answer style changes wording only. |
| `PUT /api/me/profile` | `{job_role?, grades?: string[]}` -> `Onboarding` |
| `GET /api/me/onboarding` | -> `{steps: {id: details\|grades\|helper\|classes, label, done}[], done_count, total: 4, finished, next_step, banner: "finish_setup"\|null, grades, job_role}` |
| `GET /api/me/activity?month=YYYY-MM` | -> `{month, label, previous_month, next_month, questions\|plans\|activities: {total, previous_total, weeks: {label, start, count}[], note, summary}, top_topics: {label, count}[], questions_total, standards: {code, plans}[], nothing_yet: string[], disclaimer}` |
| `POST /api/templates` (multipart `file` = .docx, <= 2 MB) | -> `{id, name, sections: {id, heading, position}[], sections_found, file_stored, note, created_at}`; `GET /api/templates`; `DELETE /api/templates/{id}` |
| `POST /api/lesson-plans/check-mine` | `{text (20-6000), grade?}` -> `{checklist: CheckResult, claims: {sentence, status: library_says\|nothing_found, evidence_label, mixed, research_says, sources, message}[], claims_note, found, disclaimer}` |
| `POST /api/activities` | `{class_id, working_on, kind: whole_class\|partner\|moving\|print\|story, minutes: 5\|10\|15\|20, note?, variant?}` -> `201 ActivityOut {id, class_id, class_name, grade, title, kind_label, minutes, summary, how_it_runs[], say_this[], words_to_call[], checks[], all_checked, you_will_need, make_it_work: {finishing_early, english_learners, cant_move_around}, why_this_works: {text, citations, note}, evidence_label, mixed, research_says, sources, board: {walls: string[], items: {word, answer}[]}, tags[], ...}`. `GET /api/activities?class_id=`, `GET /api/activities/{id}`, `POST /api/activities/{id}/presented` (204), `DELETE`. |
| `GET /api/behaviors/options` | -> `{id, label}[]` (the chips) |
| `POST /api/behaviors` | `{about: one_student\|small_group\|whole_class, observed: string[] (<= 3), description?}` -> `{about, subject, suggestions: {behavior_id, rank, title, text, why_likely, evidence_label, mixed, evidence_note, research_says, sources}[], skipped[], follow_ups: {id, label}[], plainly, disclaimer}`. `POST /api/stuck` also takes/returns `about`. |
| `GET /api/saved-items?kind=answer&grade=&topic=` | -> `{count, items: {id, title, summary, evidence_label, mixed, myth_flagged, grade, topics, created_at}[], grades, topics}`. `POST /api/saved-items` also takes `grade?`. |
| `GET/POST /api/me/trainings`, `DELETE /api/me/trainings/{id}` | POST `{title (<= 80), provider_kind: state\|district\|school\|online\|other, when_label: "Spring 2024"}`. Own list only; never reported. |
| `GET/POST /api/me/trainings/{id}/files`, `DELETE /api/me/trainings/{id}/files/{file_id}` | POST is multipart, field `files` (PDF, .docx or .txt; up to 5 per training, 10 MB each). Only redacted text chunks are kept, never the file. Owner only (another teacher gets 404). Answers can then cite her passages as sources with `kind: "your_training"`; claims resting only on them have `from_training: true`, and they never raise `evidence_label`. |
| `GET /api/library/sources` | -> `{total, current, foundational, recent_years, note, sources: {source_id, title, publisher, year, source_type, status: current\|foundational, passages, quote_only}[]}` |
| `GET /api/library/sources/{id}/passages?offset=&limit=` | -> `{source, total, offset, passages: {passage_id, section, page, text}[]}` |

## Quote-only sources (2026-11-29)
An approved CC BY-NC-ND source is retrievable but may only be quoted. When a claim rests on one, `research_says[].text` is `"exact words" (credit)` (curly quotation marks), `research_says[].quote_only` is `true`, and the matching `sources[]` entry has `quote_only: true` and `attribution`. The frontend must show that text as written (no rewording, no trimming of the credit) and may tag it "Quote". `sources[].passage_text` is still the full passage, word for word. A source in `permission` status never appears, even when approved.

## Admin review errors (2026-11-30)
`POST /admin/sources/{id}/decision` answers `422` with `detail: string[]`, one plain sentence per problem (for example "upload the license snapshot first"). Under `/admin`, a body that fails validation also returns `detail: string[]` (for example "license: String should have at most 100 characters"). Everywhere else a validation failure is still the single sentence "Please check what you entered and try again."

## Overnight changes (2026-12-01)

### Teacher template heading mapping
The browser uses the streaming draft endpoint. Each `data:` line contains one JSON event with a
`type` of `progress` (plus `stage`), `result` (plus `result`), or `error` (plus `status` and
`message`). A stream may contain heartbeat comments between events. Clients should ignore the
comments and treat the terminal event as the outcome. The service sets a two-minute stream deadline.
Authentication and request validation errors can also be returned before streaming begins.

Both draft endpoints accept `template_id: "teacher:N"` from `GET /api/templates`. A custom draft uses the reviewed upload's headings directly and returns suggestions in heading order. The optional `template_title` is display metadata. Teacher-specific fields are left for manual completion. A timed sequence and classroom review checklist are provided even if the upload has no dedicated heading. The service rejects incomplete drafts and normalizes the timed activities to the requested duration. Built-in templates keep their existing structure.

### Daily model-call cap (DB-backed)
`DAILY_MODEL_CALL_CAP` is now counted in the database (`daily_model_calls` table, one row per UTC day, atomic upsert). Previously it was an in-process counter that reset on restart. No change to the API shape; the cap is still enforced at the guard layer and returns `503` with a friendly message when exceeded. No call content is stored; counts only.

### Norms gate
When `NORMS_GATE_ENABLED` is on (default) and a question asks for a specific numeric target (words per minute, benchmark, cut score), the engine checks whether any retrieved passage states a grade-level number in a norm-like context. If not, it returns `no_research` before calling the model. This supplements the similarity threshold for questions that are topically relevant but whose specific quantitative answer is not in the library. The evidence-label rules are unchanged.

### Quote-only paraphrase retry
When the verifier drops claims because a quote-only passage was paraphrased, the generation is retried once with a system-prompt instruction to copy the exact words. If the retry still fails, the answer is returned without those claims. Normal (non-quote-only) sources never trigger the retry. Each retried question costs one additional generation call.

## Production polish (2026-12-01)

- `GET /api/library/updated` (public, no token) -> `{research_updated: "YYYY-MM-DD" | null}`: approval date of the newest approved source. The web app shows it as "Library last updated <date>" on the Research library page and in the "How we made this answer" note on answer pages (hidden on `null`). It is no longer in the footer.
- `PUT /api/auth/me/profile` (administrators only; 403 otherwise) `{name, district}` -> `Me`. Changes only the caller's own name and district.
- `POST /api/speech` `{text (1-3000 chars), voice: "Ruth" | "Joanna" | "Matthew" (default Ruth)}` -> `audio/mpeg`. `422` text holds a name or is empty; `429` rate limit; `503` natural voice off, practice mode, Polly refused, or the daily character cap reached. On any non-200 the web app falls back to the browser voice. See ADR 0007.
- `disclaimer` in every response is now: "Reading Helper gives research-based ideas. It doesn't evaluate teachers or students, and it never stores student names or work."
