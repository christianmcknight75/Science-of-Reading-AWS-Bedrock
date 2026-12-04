import { useEffect, useRef, useState } from "react";
import {
  createGroup,
  deleteGroup,
  getGradeTopics,
  getGroup,
  putGroupSkills,
  updateGroup,
  type Color,
  type Grade,
  type Topic,
} from "../api";
import { navigate, PageTitle } from "../app/router";
import { TopBar } from "../app/Shell";
import { COLORS, COLOR_SHAPE, GroupMarker } from "../components/GroupMarker";
import { Mascot } from "../components/Mascot";
import { Field, describedBy, inputClass } from "../components/Field";
import { BackLink, Button, Card, ErrorMessage } from "../components/ui";
import { apiMessage } from "../lib/apiMessage";
import { groupsChanged, useGroupList } from "../lib/useGroupList";
import { useOnboarding } from "../lib/useOnboarding";
import { gradeLabel } from "../lib/useTopics";
import { COMMON_SUPPORTS, readersText, supportText } from "../lib/supports";

const GRADES: Grade[] = ["K", "1", "2", "3"];

/** New class, or (with an id) edit one. A group is a set of kids and never holds a child's details. */
export default function NewGroup({ id }: { id?: number }) {
  const { groups } = useGroupList();
  const { onboarding } = useOnboarding();
  const [name, setName] = useState("");
  const [pickedGrade, setGrade] = useState<Grade | null>(null);
  // until the teacher picks one, a new class uses their first grade from set-up
  const grade: Grade =
    pickedGrade ?? (!id ? (onboarding?.grades?.[0] as Grade | undefined) : undefined) ?? "2";
  const [chosen, setChosen] = useState<Color | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [schedule, setSchedule] = useState("");
  const [readers, setReaders] = useState("");
  // support label -> count text ("" = label only). Only labels that are present are kept.
  const [supports, setSupports] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState("");
  const [loaded, setLoaded] = useState(!id);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!id) return;
    getGroup(id).then(
      (g) => {
        setName(g.name);
        setGrade(g.grade);
        setChosen(g.color);
        setPicked(g.focus_skills);
        setSchedule(g.schedule_label ?? "");
        setReaders(g.readers != null ? String(g.readers) : "");
        // counts of 1 or 2 are never stored, so "a few" comes back as the label alone
        setSupports(
          Object.fromEntries(g.supports.map((x) => [x.label, x.count ? String(x.count) : ""])),
        );
        setLoaded(true);
      },
      () => setError("We couldn't find that class."),
    );
  }, [id]);
  // a new group gets the next colour that is not used yet, so groups differ by colour and shape
  const used = new Set((groups ?? []).map((g) => g.color));
  const color: Color =
    chosen ??
    (id
      ? "sky"
      : (COLORS.find((c) => !used.has(c)) ?? COLORS[(groups?.length ?? 0) % COLORS.length]));
  useEffect(() => {
    getGradeTopics(grade).then(
      (r) => {
        setTopics(r.topics);
        setNote(r.note);
      },
      () => setTopics([]),
    );
  }, [grade]);
  const valid = picked.filter((k) => topics.some((t) => t.id === k));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Please give the class a name.");
      nameRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const body = {
        name: name.trim(),
        grade,
        color,
        focus_skills: valid,
        schedule_label: schedule.trim() || null,
        readers: readers.trim() ? Number(readers) : null,
        supports: Object.entries(supports).map(([label, c]) => ({
          label,
          count: c.trim() ? Number(c) : null,
        })),
      };
      const g = id ? await updateGroup(id, body) : await createGroup(body);
      if (!id && valid.length)
        await putGroupSkills(
          g.id,
          valid.map((k) => ({ skill_key: k, status: "not_yet" as const })),
        );
      groupsChanged();
      navigate(`/classes/${g.id}`);
    } catch (err) {
      setError(apiMessage(err));
      nameRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!id || !window.confirm("Remove this class and everything saved in it?")) return;
    try {
      await deleteGroup(id);
      groupsChanged();
      navigate("/classes");
    } catch (err) {
      setError(apiMessage(err));
    }
  }
  const toggle = (k: string) =>
    setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  return (
    <>
      <TopBar>
        <BackLink to={id ? `/classes/${id}` : "/classes"}>
          {id ? "Back to the class" : "My classes"}
        </BackLink>
        <PageTitle className="font-heading text-2xl font-bold leading-tight">
          {id ? "Edit class" : "New class"}
        </PageTitle>
      </TopBar>
      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="rh-rise">
          <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
            <Field
              id="class-name"
              label="Class name"
              hint="Describe the class, not the kids. Names like “Grade 2 Homeroom” or “Tuesday small group” work well."
              error={error ?? undefined}
            >
              <input
                id="class-name"
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy("class-name", "hint", error ?? undefined)}
                className={inputClass(error ?? undefined)}
                disabled={!loaded}
              />
            </Field>
            <fieldset>
              <legend className="mb-2 font-semibold">Grade</legend>
              <div className="grid grid-cols-4 gap-1 rounded-row bg-tint-2 p-1">
                {GRADES.map((g) => (
                  <label
                    key={g}
                    className={`flex min-h-target cursor-pointer items-center justify-center rounded-row font-bold ${
                      grade === g
                        ? "bg-surface text-ink shadow-[inset_0_0_0_2px_var(--color-primary)]"
                        : "text-ink-soft"
                    }`}
                  >
                    <input
                      type="radio"
                      name="grade"
                      value={g}
                      checked={grade === g}
                      onChange={() => setGrade(g)}
                      className="sr-only"
                    />
                    <span aria-hidden="true">{g}</span>
                    <span className="sr-only">{gradeLabel(g)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="class-schedule"
                label="When do you teach them? (optional)"
                hint="Such as Reading 9:15–10:30."
              >
                <input
                  id="class-schedule"
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value)}
                  maxLength={40}
                  autoComplete="off"
                  aria-describedby="class-schedule-hint"
                  className={inputClass()}
                />
              </Field>
              <Field
                id="class-readers"
                label="Number of readers (optional)"
                hint="For one or two children, leave it blank. We show “a few” and never keep a number under 3."
              >
                <input
                  id="class-readers"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={60}
                  value={readers}
                  onChange={(e) => setReaders(e.target.value)}
                  aria-describedby="class-readers-hint"
                  className={inputClass()}
                />
              </Field>
            </div>
            <fieldset>
              <legend className="font-semibold">Supports to build in</legend>
              <p className="mb-2 text-sm text-muted">
                Pick any that apply. Add a number if you like: numbers under 3 are shown as “a few”
                and not kept.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  ...COMMON_SUPPORTS,
                  ...Object.keys(supports).filter(
                    (l) => !(COMMON_SUPPORTS as readonly string[]).includes(l),
                  ),
                ].map((label) => {
                  const on = label in supports;
                  return (
                    <div
                      key={label}
                      className={`flex min-h-target items-center gap-3 rounded-row p-3 ${
                        on
                          ? "bg-tint shadow-[inset_0_0_0_2px_var(--color-primary)]"
                          : "bg-surface shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                      }`}
                    >
                      <label className="flex flex-1 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() =>
                            setSupports((m) => {
                              const next = { ...m };
                              if (label in next) delete next[label];
                              else next[label] = "";
                              return next;
                            })
                          }
                          className="h-5 w-5 accent-[var(--color-primary)]"
                        />
                        <span className="font-semibold">{label}</span>
                      </label>
                      {on && (
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={60}
                          aria-label={`How many: ${label} (optional)`}
                          value={supports[label]}
                          onChange={(e) => setSupports((m) => ({ ...m, [label]: e.target.value }))}
                          className="min-h-target w-20 rounded-row bg-surface px-2 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex gap-2">
                <label htmlFor="class-custom" className="sr-only">
                  Add another support
                </label>
                <input
                  id="class-custom"
                  value={custom}
                  maxLength={40}
                  onChange={(e) => setCustom(e.target.value)}
                  placeholder="Add another support"
                  autoComplete="off"
                  className={`${inputClass()} flex-1`}
                />
                <Button
                  onClick={() => {
                    const l = custom.trim();
                    if (l) setSupports((m) => ({ ...m, [l]: "" }));
                    setCustom("");
                  }}
                >
                  Add
                </Button>
              </div>
            </fieldset>
            <fieldset>
              <legend className="font-semibold">What will you work on?</legend>
              <p className="mb-2 text-sm text-muted">
                Topics grade {grade} readers usually study. Pick any; you can change them later.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {topics.map((t) => {
                  const on = picked.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`flex min-h-target cursor-pointer items-start gap-3 rounded-row p-3 ${
                        on
                          ? "bg-tint shadow-[inset_0_0_0_2px_var(--color-primary)]"
                          : "bg-surface shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(t.id)}
                        className="mt-1 h-5 w-5 accent-[var(--color-primary)]"
                      />
                      <span>
                        <span className="block font-semibold">{t.name}</span>
                        <span className="text-sm text-muted">{t.area}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-sm text-muted">{note}</p>
            </fieldset>
            {error && !name.trim() && <ErrorMessage>{error}</ErrorMessage>}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              {id ? (
                <Button icon="trash" onClick={remove}>
                  Remove class
                </Button>
              ) : (
                <span />
              )}
              <span className="flex gap-2">
                <Button onClick={() => navigate(id ? `/classes/${id}` : "/classes")}>Cancel</Button>
                <Button type="submit" variant="primary" icon="check" disabled={busy || !loaded}>
                  {id ? "Save class" : "Create class"}
                </Button>
              </span>
            </div>
          </form>
        </Card>
        <div className="flex flex-col gap-[14px]">
          <div
            className="rh-hero rh-rise relative min-h-[300px] overflow-hidden p-6"
            aria-label="Preview"
          >
            <p className="text-sm font-semibold text-sky-ink">Preview</p>
            <p className="mt-2 flex items-center gap-2 font-heading text-2xl font-extrabold leading-tight tracking-[-0.02em]">
              <GroupMarker color={color} size={14} />
              {name.trim() || "Your class"}
            </p>
            <p className="mt-2">
              {[
                gradeLabel(grade),
                schedule.trim(),
                readersText({
                  readers: Number(readers) >= 3 ? Number(readers) : null,
                  readers_few: Number(readers) > 0 && Number(readers) < 3,
                }),
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
            <ul aria-label="Supports" className="mt-2 flex flex-wrap gap-1.5">
              {Object.entries(supports).map(([label, c]) => {
                const n = Number(c);
                return (
                  <li
                    key={label}
                    className="rounded-full bg-notice-bg px-2.5 py-1 text-xs font-semibold text-notice-text"
                  >
                    {supportText({ label, count: n >= 3 ? n : null, few: n > 0 && n < 3 })}
                  </li>
                );
              })}
            </ul>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {valid.map((k) => (
                <li
                  key={k}
                  className="inline-flex min-h-10 max-w-full items-center rounded-full bg-surface px-3 py-2 text-sm font-semibold leading-tight text-info"
                >
                  {topics.find((t) => t.id === k)?.name.split(" (")[0]}
                </li>
              ))}
            </ul>
            <div aria-hidden="true" className="absolute bottom-0 right-4">
              <Mascot size={120} />
            </div>
          </div>
          <Card className="rh-rise text-sm">
            <h2 className="font-heading text-base font-bold">What a class keeps</h2>
            <p className="mt-2 text-muted">
              Lesson plans, stories and saved answers you use with this class, and which skills
              you’ve taught. New lessons can build on it.
            </p>
            <p className="mt-2 text-muted">It never stores anything about individual children.</p>
            <p className="mt-2 text-muted">
              Marker: <GroupMarker color={color} /> <span>{COLOR_SHAPE[color]}</span>, different
              from your other classes.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
