import { useState } from "react";
import {
  putProfile,
  type AnswerStyle,
  type Grade,
  type HelperColor,
  type Onboarding,
} from "../api";
import { HELPER_COLORS } from "../api";
import { useHelper } from "../app/helper";
import { Link, PageTitle, navigate } from "../app/router";
import { useSettings } from "../app/settings";
import { Field, inputClass } from "../components/Field";
import { Icon } from "../components/Icon";
import { Mascot } from "../components/Mascot";
import { Button, ErrorMessage, ToggleChip } from "../components/ui";
import { apiMessage } from "../lib/apiMessage";
import { useGroupList } from "../lib/useGroupList";
import { onboardingChanged, useOnboarding } from "../lib/useOnboarding";

// Grades 4 and 5 are defined in config but switched off: they are never offered here.
const GRADES: Grade[] = ["K", "1", "2", "3"];
const ROLES = [
  "Classroom teacher",
  "Reading coach or interventionist",
  "School leader",
  "District staff",
  "Other",
];
const STYLES: { id: AnswerStyle; label: string }[] = [
  { id: "straight", label: "Straight to the point" },
  { id: "explain", label: "Explain it to me" },
  { id: "kid_friendly", label: "Kid-friendly, I read it aloud" },
];
type Step = Onboarding["steps"][number]["id"];
const ORDER: Step[] = ["details", "grades", "helper", "classes"];

/** Set-up, four steps: your details, grades, your helper, your classes. Each step saves on its own. */
export default function Setup() {
  const { onboarding, reload } = useOnboarding();
  const helper = useHelper();
  // wait for the saved choices, so the form can start from them
  if (!onboarding || !helper.server)
    return (
      <p role="status" className="p-6 text-muted">
        Loading your set-up…
      </p>
    );
  return <SetupForm onboarding={onboarding} reload={reload} />;
}

function SetupForm({ onboarding, reload }: { onboarding: Onboarding; reload: () => void }) {
  const helper = useHelper();
  const { settings, set } = useSettings();
  const { groups } = useGroupList();
  const [step, setStep] = useState<Step>(onboarding.next_step ?? "helper");
  const [role, setRole] = useState(onboarding.job_role ?? "Classroom teacher");
  const [grades, setGrades] = useState<Grade[]>(onboarding.grades);
  const [name, setName] = useState(helper.name);
  const [color, setColor] = useState<HelperColor>(helper.color as HelperColor);
  const [style, setStyle] = useState<AnswerStyle>(helper.server?.answer_style ?? "straight");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const at = step;
  const idx = ORDER.indexOf(at);
  async function save(next: () => Promise<unknown>, to: Step | "home") {
    setBusy(true);
    setError(null);
    try {
      await next();
      onboardingChanged();
      reload();
      if (to === "home") navigate("/");
      else setStep(to);
    } catch (e) {
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-5 px-4 py-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-heading text-lg font-extrabold">Setting up</p>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span>Text size</span>
          {(["normal", "large", "xl"] as const).map((v, i) => (
            <button
              key={v}
              type="button"
              aria-pressed={settings.textSize === v}
              onClick={() => set("textSize", v)}
              className={`min-h-target min-w-target rounded-tile text-sm font-bold ${settings.textSize === v ? "bg-ink text-white" : "hover:bg-tint"}`}
            >
              {["A-", "A", "A+"][i]}
              <span className="sr-only"> {["smaller", "bigger", "biggest"][i]} text</span>
            </button>
          ))}
          <span className="px-2 font-semibold text-ink">English</span>
        </div>
      </header>
      <nav aria-label="Set-up steps">
        <ol className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {ORDER.map((id, i) => {
            const s = onboarding?.steps.find((x) => x.id === id);
            const current = id === at;
            return (
              <li
                key={id}
                className="flex items-center gap-2"
                aria-current={current ? "step" : undefined}
              >
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${s?.done ? "bg-ok-bg text-ok" : current ? "bg-ink text-white" : "bg-tint-2 text-ink-soft"}`}
                >
                  {s?.done ? <Icon name="check" className="h-4 w-4" /> : i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(id)}
                  className={`min-h-target text-sm ${current ? "font-bold" : "text-ink-soft"}`}
                >
                  {s?.label ?? id}
                  {s?.done && <span className="sr-only"> (done)</span>}
                </button>
              </li>
            );
          })}
          <li className="ml-auto text-sm text-muted">Step {idx + 1} of 4</li>
        </ol>
      </nav>
      <div className="grid gap-4 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <div className="rh-hero flex flex-col items-center justify-center gap-2 rounded-hero p-6 text-center">
          <Mascot size={170} color={at === "helper" ? color : undefined} testId="mascot-setup" />
          <p className="font-heading text-2xl font-extrabold" data-testid="preview-name">
            {at === "helper" ? name || "Your helper" : helper.name}
          </p>
          <p className="text-sm text-sky-ink">Your reading helper</p>
        </div>
        <section aria-labelledby="step-h" className="rh-card rounded-card bg-surface p-6">
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {at === "details" && (
            <>
              <PageTitle className="font-heading text-3xl font-extrabold" title="Your details">
                Your details
              </PageTitle>
              <p id="step-h" className="mt-1 text-muted">
                You can change these any time. We do not ask for a school or for anything about
                students.
              </p>
              <div className="mt-4 max-w-sm">
                <Field id="setup-role" label="Your role">
                  <select
                    id="setup-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className={inputClass()}
                  >
                    {ROLES.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="mt-5 flex gap-3">
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={() => save(() => putProfile({ job_role: role }), "grades")}
                >
                  Next: grades you teach
                </Button>
              </div>
            </>
          )}
          {at === "grades" && (
            <>
              <PageTitle className="font-heading text-3xl font-extrabold" title="Grades you teach">
                Grades you teach
              </PageTitle>
              <p id="step-h" className="mt-1 text-muted">
                Pick every one that applies. This decides which research and standards you see.
              </p>
              <div role="group" aria-labelledby="step-h" className="mt-4 flex flex-wrap gap-2">
                {GRADES.map((g) => (
                  <ToggleChip
                    key={g}
                    pressed={grades.includes(g)}
                    onClick={() =>
                      setGrades((c) => (c.includes(g) ? c.filter((x) => x !== g) : [...c, g]))
                    }
                  >
                    {g === "K" ? "Kindergarten" : `Grade ${g}`}
                  </ToggleChip>
                ))}
              </div>
              <div className="mt-5 flex gap-3">
                <Button onClick={() => setStep("details")}>Back</Button>
                <Button
                  variant="primary"
                  disabled={busy || grades.length === 0}
                  onClick={() => save(() => putProfile({ grades }), "helper")}
                >
                  Next: your helper
                </Button>
              </div>
            </>
          )}
          {at === "helper" && (
            <>
              <PageTitle
                className="font-heading text-3xl font-extrabold"
                title="Give your helper a name"
              >
                Give your helper a name
              </PageTitle>
              <p id="step-h" className="mt-1 text-muted">
                Some teachers introduce the helper to the class, so pick something you’d be happy
                saying out loud. You can change it any time.
              </p>
              <div className="mt-4 max-w-sm">
                <Field
                  id="helper-name"
                  label="Name"
                  hint="Up to 20 letters. Please don’t use a student’s name."
                >
                  <input
                    id="helper-name"
                    value={name}
                    maxLength={20}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="off"
                    aria-describedby="helper-name-hint"
                    className={inputClass()}
                  />
                </Field>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">Or try</span>
                {(
                  helper.server?.suggested_names ?? [
                    "Pip",
                    "Hoot",
                    "Sage",
                    "Olive",
                    "Scout",
                    "Professor",
                  ]
                ).map((n) => (
                  <ToggleChip key={n} pressed={name === n} onClick={() => setName(n)}>
                    {n}
                  </ToggleChip>
                ))}
              </div>
              <fieldset className="mt-5">
                <legend className="mb-2 font-semibold">Colour</legend>
                <div className="flex flex-wrap gap-2">
                  {HELPER_COLORS.map((c) => (
                    <label
                      key={c.key}
                      className={`flex min-h-target cursor-pointer items-center gap-2 rounded-row px-4 font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-amber ${color === c.key ? "bg-tint shadow-[inset_0_0_0_2px_var(--color-primary)]" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-control-border)]"}`}
                    >
                      <input
                        type="radio"
                        name="helper-color"
                        className="sr-only"
                        checked={color === c.key}
                        onChange={() => setColor(c.key)}
                      />
                      <span
                        aria-hidden="true"
                        className="inline-block h-5 w-5 rounded-md"
                        style={{ background: c.hex }}
                      />
                      {c.label}
                      {color === c.key && <Icon name="check" className="h-4 w-4" />}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-sm text-muted">
                  Every colour has been checked for contrast, so the helper stays readable either
                  way.
                </p>
              </fieldset>
              <fieldset className="mt-5 border-t border-line pt-4">
                <legend className="mb-2 font-semibold">How should it talk to you?</legend>
                <div className="flex flex-wrap gap-2">
                  {STYLES.map((s) => (
                    <label
                      key={s.id}
                      className={`flex min-h-target cursor-pointer items-center rounded-row px-4 font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-amber ${style === s.id ? "bg-ink text-white" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-control-border)]"}`}
                    >
                      <input
                        type="radio"
                        name="style"
                        className="sr-only"
                        checked={style === s.id}
                        onChange={() => setStyle(s.id)}
                      />
                      {s.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button onClick={() => setStep("grades")}>Back</Button>
                <Button
                  variant="primary"
                  disabled={busy || !name.trim()}
                  onClick={() =>
                    save(
                      () =>
                        helper.update({
                          helper_name: name.trim(),
                          helper_color: color,
                          answer_style: style,
                        }),
                      "classes",
                    )
                  }
                >
                  Next: your classes
                </Button>
                <button
                  type="button"
                  onClick={() => setStep("classes")}
                  className="inline-flex min-h-target items-center font-semibold text-primary underline"
                >
                  Skip for now
                </button>
              </div>
              <p className="mt-4 text-sm text-muted">
                Naming the helper is just for you and your class. Nothing here changes the research,
                the citations, or how sure the answers are.
              </p>
            </>
          )}
          {at === "classes" && (
            <>
              <PageTitle className="font-heading text-3xl font-extrabold" title="Your classes">
                Your classes
              </PageTitle>
              <p id="step-h" className="mt-1 text-muted">
                A class is a group and what it is working on. Add the ones you plan for. No student
                names are stored.
              </p>
              <ul className="mt-4 flex flex-col gap-2">
                {(groups ?? []).map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center gap-2 rounded-row bg-bg p-3 font-semibold"
                  >
                    <Icon name="check" className="h-4 w-4 text-ok" />
                    {g.name}
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button onClick={() => setStep("helper")}>Back</Button>
                <Link
                  to="/classes/new"
                  className="inline-flex min-h-target items-center gap-2 rounded-row bg-surface px-5 font-semibold shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                >
                  <Icon name="plus" className="h-4 w-4" /> Add a class
                </Link>
                <Button variant="primary" onClick={() => save(async () => undefined, "home")}>
                  Finish
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
