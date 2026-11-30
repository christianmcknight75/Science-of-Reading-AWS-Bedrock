import { useEffect, useState } from "react";
import {
  buildActivity,
  getClassActivity,
  type ActivityKind,
  type ClassActivity,
  type Group,
} from "../api";
import { Link, PageTitle, navigate, useLocation } from "../app/router";
import { TopBar } from "../app/Shell";
import { EvidenceLabel } from "../components/EvidenceLabel";
import { Field, inputClass } from "../components/Field";
import { ReadAloud } from "../components/ReadAloud";
import { Citations, SourceList, SourcesScope } from "../components/Sources";
import { VoiceButton } from "../components/VoiceButton";
import { Badge, Button, Card, ErrorMessage, ExampleChip } from "../components/ui";
import { apiMessage } from "../lib/apiMessage";
import { useCurrentClass } from "../lib/currentClass";
import { readersText } from "../lib/supports";
import { useTopics } from "../lib/useTopics";

const KINDS: { id: ActivityKind; label: string }[] = [
  { id: "whole_class", label: "Whole-class game" },
  { id: "partner", label: "Partner work" },
  { id: "moving", label: "Up and moving" },
  { id: "print", label: "Print and go" },
  { id: "story", label: "Decodable story" },
];
const MINUTES: { value: 5 | 10 | 15 | 20; label: string }[] = [
  { value: 5, label: "5 minutes, a quick filler" },
  { value: 10, label: "10 minutes" },
  { value: 15, label: "15 minutes" },
  { value: 20, label: "20 minutes, a full block" },
];

export function ActivityCard({ a }: { a: ClassActivity }) {
  return (
    <SourcesScope sources={a.sources} example={!!a.example}>
      <Card as="article" aria-labelledby="act-title" className="rh-rise">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="act-title" className="font-heading text-3xl font-extrabold tracking-[-0.02em]">
            {a.title}
          </h2>
          <span className="flex items-center gap-2">
            {a.example && <ExampleChip />}
            {a.all_checked && <Badge tone="ok">Every word checked</Badge>}
          </span>
        </div>
        <ul aria-label="About this activity" className="mt-3 flex flex-wrap gap-1.5">
          {a.tags.map((t) => (
            <li
              key={t}
              className="rounded-full bg-tint-2 px-3 py-1 text-xs font-bold text-ink-soft"
            >
              {t}
            </li>
          ))}
        </ul>
        <p className="mt-4">{a.summary}</p>
        <h3 className="mt-5 font-heading text-sm font-bold uppercase tracking-wide text-muted">
          How it runs
        </h3>
        <ol className="mt-2 list-decimal space-y-1 pl-6">
          {a.how_it_runs.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        {a.say_this.map((line) => (
          <div key={line} className="mt-4 rounded-row bg-warm p-4">
            <p className="flex items-center justify-between gap-3 text-xs font-bold uppercase tracking-wide text-notice-text">
              Say this
              <ReadAloud text={line} label="Hear it" />
            </p>
            <p className="mt-1 text-lg">“{line}”</p>
          </div>
        ))}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-muted">
              Words to call
            </h3>
            <p className="mt-1 font-semibold">{a.words_to_call.join(" · ")}</p>
            <p className="text-sm text-muted">
              All use sounds this class has been taught. Checked in code, not by the model.
            </p>
          </div>
          <div>
            <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-muted">
              You’ll need
            </h3>
            <p className="mt-1">{a.you_will_need}</p>
          </div>
        </div>
        <h3 className="mt-5 font-heading text-base font-bold text-info">
          Make it work for everyone
        </h3>
        <dl className="mt-2 grid gap-4 sm:grid-cols-3">
          {[
            ["Finishing early", a.make_it_work.finishing_early],
            ["English learners", a.make_it_work.english_learners],
            ["Can’t move around", a.make_it_work.cant_move_around],
          ].map(([t, d]) => (
            <div key={t}>
              <dt className="font-bold">{t}</dt>
              <dd className="text-sm">{d}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 border-t border-line pt-4">
          <h3 className="font-heading text-base font-bold text-info">Why this works</h3>
          <div className="mt-1">
            <EvidenceLabel label={a.evidence_label} mixed={a.mixed} />
          </div>
          <p className="mt-2 text-sm">
            <span className="font-bold">Research says: </span>
            {a.why_this_works.text} <Citations ns={a.why_this_works.citations} />
          </p>
          <p className="mt-1 text-sm text-muted">{a.why_this_works.note}</p>
          <details className="mt-1">
            <summary className="inline-flex min-h-target cursor-pointer items-center font-semibold text-primary underline">
              Where this comes from
            </summary>
            <SourceList />
          </details>
        </div>
      </Card>
      <section className="print-only" aria-hidden="true">
        <h2>{a.title}: word cards</h2>
        <ul>
          {a.words_to_call.map((w) => (
            <li key={w} style={{ fontSize: "48pt", pageBreakInside: "avoid" }}>
              {w}
            </li>
          ))}
        </ul>
      </section>
    </SourcesScope>
  );
}

export default function Activities() {
  const { query } = useLocation();
  const { classes, current } = useCurrentClass();
  const { name } = useTopics();
  const [classId, setClassId] = useState<number | null>(null);
  const [topic, setTopic] = useState(query.get("on") ?? "");
  const [kind, setKind] = useState<ActivityKind>(
    (query.get("kind") as ActivityKind) || "whole_class",
  );
  const [minutes, setMinutes] = useState<5 | 10 | 15 | 20>(5);
  const [note, setNote] = useState("");
  const [variant, setVariant] = useState(0);
  const [result, setResult] = useState<ClassActivity | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen: Group | undefined = classes?.find((c) => c.id === (classId ?? current?.id));
  const topics = chosen ? chosen.working_on.map((k) => name(chosen.grade, k)) : [];
  const topicNow = topic || topics[0] || "";

  async function build(v: number) {
    if (!chosen) return;
    if (kind === "story") {
      navigate("/teaching/story", { group: String(chosen.id) });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResult(
        await buildActivity({
          class_id: chosen.id,
          working_on: topicNow.trim() || "short vowels",
          kind,
          minutes,
          note: note.trim() || undefined,
          variant: v,
        }),
      );
      setVariant(v);
    } catch (e) {
      setResult(null);
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const chip = (on: boolean) =>
    `inline-flex min-h-target items-center gap-1 rounded-row px-4 text-sm font-semibold ${
      on
        ? "bg-ink text-white"
        : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)] hover:bg-tint"
    }`;
  return (
    <>
      <TopBar>
        <p className="text-sm font-semibold text-muted">Classroom activities</p>
      </TopBar>
      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Card className="rh-rise">
          <PageTitle
            className="font-heading text-2xl font-extrabold"
            title="Build a class activity"
          >
            Build a class activity
          </PageTitle>
          <p className="text-sm text-muted">Something you and the students do together.</p>
          <form
            className="mt-4 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void build(0);
            }}
          >
            <Field
              id="act-class"
              label="1. Which class?"
              hint="Sounds and words come from what this class has been taught."
            >
              <select
                id="act-class"
                value={chosen?.id ?? ""}
                onChange={(e) => {
                  setClassId(Number(e.target.value));
                  setTopic("");
                }}
                aria-describedby="act-class-hint"
                className={inputClass()}
              >
                {(classes ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {[c.name, readersText(c)].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="act-topic" label="2. What are you working on?">
              <select
                id="act-topic"
                value={topicNow}
                onChange={(e) => setTopic(e.target.value)}
                className={inputClass()}
              >
                {topicNow && !topics.includes(topicNow) && (
                  <option value={topicNow}>{topicNow}</option>
                )}
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
            <fieldset>
              <legend className="mb-2 font-semibold">3. What kind of activity?</legend>
              <div className="flex flex-wrap gap-2">
                {KINDS.map((k) => (
                  <label key={k.id} className={`${chip(kind === k.id)} cursor-pointer`}>
                    <input
                      type="radio"
                      name="kind"
                      className="sr-only"
                      checked={kind === k.id}
                      onChange={() => setKind(k.id)}
                    />
                    {k.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field id="act-min" label="4. How long have you got?">
              <select
                id="act-min"
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value) as 5 | 10 | 15 | 20)}
                className={inputClass()}
              >
                {MINUTES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="act-note" label="Anything to work around? (optional)">
              <div className="flex gap-2">
                <input
                  id="act-note"
                  value={note}
                  maxLength={120}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Right after lunch, they are wiggly"
                  autoComplete="off"
                  className={`${inputClass()} flex-1`}
                />
                <VoiceButton onText={(t) => setNote((x) => `${x} ${t}`.trim())} />
              </div>
            </Field>
            <p className="text-sm text-muted">Please don’t type student names.</p>
            <Button type="submit" variant="primary" icon="spark" disabled={busy || !chosen}>
              {kind === "story" ? "Open the story maker" : "Build the activity"}
            </Button>
          </form>
        </Card>
        <div className="flex flex-col gap-[14px]">
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {busy && (
            <p role="status" className="text-muted">
              Building your activity and checking every word…
            </p>
          )}
          {!result && !busy && !error && (
            <Card tone="tint" className="rh-rise">
              <h2 className="font-heading text-xl font-bold">Your activity shows up here</h2>
              <p className="mt-1">
                Pick a class and what it is working on. Every word I suggest is checked against the
                sounds that class has been taught.
              </p>
            </Card>
          )}
          {result && (
            <>
              <ActivityCard a={result} />
              <div className="no-print flex flex-wrap gap-3">
                <Button icon="print" onClick={() => window.print()}>
                  Print the word cards
                </Button>
                <Button
                  icon="board"
                  onClick={() => result.id && navigate(`/activities/${result.id}/board`)}
                >
                  Show on the class board
                </Button>
                <Button onClick={() => void build(variant + 1)}>Try another version</Button>
                <Button
                  variant="primary"
                  onClick={() => navigate("/plans", { group: String(result.class_id) })}
                >
                  Add to a lesson plan
                </Button>
              </div>
              <p className="no-print text-sm text-muted">
                Saved in {result.class_name}’s history.{" "}
                <Link
                  to={`/classes/${result.class_id}`}
                  className="inline-flex min-h-target items-center font-semibold text-primary underline"
                >
                  Open it there
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** /activities/:id: an activity by its own address (used when the board is opened in another window). */
export function useActivity(id: number) {
  const [a, setA] = useState<ClassActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getClassActivity(id).then(setA, (e) => setError(apiMessage(e)));
  }, [id]);
  return { activity: a, error };
}
