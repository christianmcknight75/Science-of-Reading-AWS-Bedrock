# Reading Helper: design rules (Sky)

This file is the single source of truth for the UI. Mockups: `docs/design/sky/*.html` (open in a browser; ignore the `<x-dc>`, `<helmet>` and `support.js` wrappers, they come from the design tool). When a mockup and this file disagree, this file wins. Our own brand wins over any third-party skill default.

## Feel
Joyful but calm, for adults who work with kids. One strong colour area per screen; everything else quiet. Professional tool, not a children's app.

## Colour tokens
| Token | Hex | Use |
|---|---|---|
| `--color-bg` | `#F4F6FC` | Page background |
| `--color-surface` | `#FFFFFF` | Cards, sidebar |
| `--color-ink` | `#0B1033` | Text, dark cards, primary buttons |
| `--color-muted` | `#4B5383` | Secondary text (7.3:1 on white; never lighter) |
| `--color-primary` | `#2032C4` | Links, accents, active states, citation chips text `#1A2799` |
| `--color-sky` | `#A9DCFF` | The one hero area per screen (banner) |
| `--color-sky-ink` | `#0B4F86` | Small labels on sky |
| `--color-tint` | `#E8F4FF` / `#E8EBFF` | Icon tiles, selected states |
| `--color-butter` | `#FFD86B` | Accents on navy (icons, "New", one CTA on navy) |
| `--color-amber` | `#F59E0B` | Focus ring, live dot |
| `--color-coral` | `#FF8A6B` | Group marker, Wren cheeks |
| `--color-ok` | `#0E5C3A` on `#DDF5EA` | "Plan ready", "It worked", "Taught" |
| `--color-warn` | `#7A4A00` on `#FFF1D2` | "Draft", "So-so", warnings |
| `--color-info` | `#1A2799` on `#E8EBFF` | "In progress", "Research says" |
| `--color-line` | `#EEF0F8` | Dividers |

Rules:
- Text on sky is always ink `#0B1033` (14:1). **Never white text on saturated blue** (it vibrates and strains the eyes).
- Status never by colour alone: always a word ("Plan ready"); group markers also differ by shape (square, circle, diamond).
- Check every new pair with WCAG 2 ≥ 4.5:1 (body) and APCA ≥ Lc 60.

## Type
- Headings: **Bricolage Grotesque** 700–800, tight letter-spacing (−0.02 to −0.035em). Hero 40–66px, page title 24px, card title 18–20px.
- Body/UI: **Hanken Grotesk** 400–700, 15–16px body, 13px meta.
- Self-host via `@fontsource/bricolage-grotesque` and `@fontsource/hanken-grotesk` (SIL OFL), as we already do for Lexend/Atkinson.
- Decodable stories: 24px, line-height 1.75, max 34 characters per line.
- Avoid: italic accent words in headlines, ALL-CAPS labels, middle-dot "A · B" meta strings, "→" appended to links.
- Numbers that line up use `font-variant-numeric: tabular-nums`.

## Shape and depth
- Radii: page hero 28px, cards 24px, inner rows 14–20px, chips 99px, small tiles 14px. Child radius ≤ parent.
- Card edge: `box-shadow: inset 0 0 0 1px rgba(11,16,51,.05)` (not grey borders).
- Lift on hover (pointer devices only): `0 22px 40px -22px rgba(11,16,51,.45)` + translateY(-2px).
- Spacing grid: 14px between cards, 22–24px card padding.

## Layout
- Sidebar (236–250px) + main (max-width 1180px). Under 760px the sidebar stacks full width and decorative Wren hides.
- Sidebar: logo (small Wren) with "Grades K–3" (the logo is the Home link); nav (Ask a question, Lesson plans, Classroom activities, Reading behaviors); **My classes** list with "+"; **one** "My learning" item (its three tabs, Saved answers, Trainings I’ve done and Research library, are pages at /learning/saved, /learning/trainings, /learning/library and are never also in the sidebar); Text size & read aloud card.
- Top bar: page title or breadcrumb (left); class switcher, ⌘K search and the user menu (assistant name, text size, read aloud, high contrast, language, grades and helper, sign out) on the right.
- One sky banner per screen at the top; one navy card at most per row.

## Motion
- One page-load sequence (fade + 12px rise, 520ms, `cubic-bezier(.23,1,.32,1)`), buttons scale to .975 on press. No hover effects on touch.
- Wren bobs gently (3.6s). Everything off under `prefers-reduced-motion`.

## Wren (mascot)
- Source: `docs/design/sky/wren.svg` (navy body, yellow crest, blue wings, open blue book). Replace the old Wren in `components/Mascot.tsx`, keeping its states (idle, thinking, pointing, nothing) and `aria-hidden`.
- Wren only on: logo, home banner (with the "Stuck on what to ask?" bubble), New group preview, loading, empty and "no research" screens, sign-in.
- **Never** inside an answer, next to citations or evidence labels.
- Never place Wren on a background of its own blues (`#2032C4`, `#2E44E0`); sky `#A9DCFF` or white only.

## Words
Plain verbs, sentence case, teacher's point of view. Buttons say what happens ("Save to Word", "Build this lesson"). Group names describe sets of kids, never children. "Research says" vs "Our suggestion" labels on every step.

## Accessibility floor
Real `<button>`/`<a>`/`<label>`; visible amber focus ring; targets ≥ 44px; axe-core clean; read-aloud and text-size controls kept; no information by colour alone.

## What we learned building it (2026-11-28)
- **Targets are 48px, not 44px**, because the project rules say so. The mockup's 34px chips are 48px tall in the app. Inline links in running text also need `inline-flex min-h-target`.
- **Focus ring:** amber outline plus a 2px ink edge, so it shows on white, sky and navy.
- **Buttons:** primary is ink with white text; butter is the one CTA on navy; a pressed chip is a tint with an ink-blue 2px edge and a check mark, never white-on-blue.
- **Cards** use the inset hairline from the tokens (`rh-card`); the one sky banner is `PageHero`. Never nest a card in a card.
- **Research vs idea on a plan:** a research step is a separate "Research says" block (badge, claim, citation chips) above the step's "Our suggestion" text. Never put research wording on suggestion text.
- **Group markers** differ by shape as well as colour (square, circle, diamond, triangle, hexagon, pentagon).
- **Motion:** only `rh-rise` on page load, press scale, Wren's bob. Under reduced motion (OS or the in-app switch) every animation and transition is `none`, checked by a test.
- **Layout under 760px** (Tailwind `md`): the sidebar stacks above the content and the decorative Wren hides. Long labels need `min-w-0` or a `min-w` on the flexible child; selects need `max-w-full`.
- **Tokens only:** colours come from `tokens.css`; a new theme is a one-file change. Status chips use `Badge` tones (`ok`, `warn`, `info`, `plain`, `ink`).
- **Tabs and chips** are real `role="tab"` (arrow keys) or `aria-pressed` buttons. The group picker is a native `<select>` for keyboard and screen-reader use.

## Added 2026-11-29 (teammate wireframes)
- **Source of truth:** the teammate wireframes in `docs/design/teammate/` give each screen's layout; this file gives tokens, Wren and accessibility. Conflicts are listed in the PR.
- **Helper colour:** Midnight `#0B1033`, Pine `#14614A`, Plum `#6A3C9C`, Cinnamon `#85400D`, Cobalt `#2032C4`. Each is ≥ 4.5:1 (WCAG) and ≥ Lc 60 (APCA) on white and on sky (`api/tests/test_settings.py`). Wren follows the name and colour everywhere and sits only on white or sky, never on a background of its own colour. A Cobalt Wren gets midnight wings and book so they do not blend into the body.
- **Voice input** ("Say it", "Ask out loud", "Talk instead of typing") is built but off (`VOICE_INPUT_ENABLED=false`). While off the controls are not rendered at all.
- **Charts:** every bar carries its number, one hue only, the busiest bar is outlined *and* named in words, and a text summary and a screen-reader table sit with the chart.
- **Class board:** dark page, rem-based type (text size still works, plus A-/A+ on the board), buttons ≥ 64px, keys: space or → next, ← back, R spelling, Esc leave. In two-screen mode the script and answers stay on the teacher view; the board shows only the word and the walls, and the answer only after "Show the spelling".
- **Support counts:** never show a count under 3: "a few", or the label alone.
- **Text-size buttons** show "A-" and "A+" as visible text with the words after them for screen readers (an `aria-label` that differs from the visible text fails axe `label-content-name-mismatch`).
- **One link per destination in a view:** the sidebar and a page's own tabs never repeat a label (tested).
