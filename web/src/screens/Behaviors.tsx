import { useState } from "react";
import {
  getBehaviorOptions,
  runBehaviors,
  saveItem,
  type About,
  type BehaviorResult,
  type BehaviorSuggestion,
} from "../api";
import { Link, navigate, useLocation } from "../app/router";
import { TopBar } from "../app/Shell";
import { EvidenceLabel } from "../components/EvidenceLabel";
import { PageHero } from "../components/PageHero";
import { Citations, SourceList, SourcesScope } from "../components/Sources";
import { VoiceButton } from "../components/VoiceButton";
import { Button, Card, ErrorMessage } from "../components/ui";
import { apiMessage } from "../lib/apiMessage";
import { startAsk } from "../lib/pendingAsk";
import { useAsync } from "../lib/useAsync";

const ABOUT: { id: About; label: string }[] = [
  { id: "one_student", label: "One student" },
  { id: "small_group", label: "A small group" },
  { id: "whole_class", label: "The whole class" },
];
const MAX = 3;

function Suggestion({ s }: { s: BehaviorSuggestion }) {
  return (
    <SourcesScope sources={s.sources} example={false}>
      <Card as="article" aria-labelledby={`b-${s.behavior_id}`} className="rh-rise">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">{s.rank}</p>
          <EvidenceLabel label={s.evidence_label} mixed={s.mixed} />
        </div>
        <h3 id={`b-${s.behavior_id}`} className="mt-1 font-heading text-2xl font-extrabold">
          {s.title}
        </h3>
        <div className="mt-3 rounded-row bg-warm p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-notice-text">
            Idea for your class
          </p>
          <p className="mt-1">{s.text}</p>
          <p className="mt-2 text-sm">
            <strong>Why this is likely.</strong> {s.why_likely}
          </p>
        </div>
        <div className="mt-3">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Research says</p>
          <ul className="mt-1 flex flex-col gap-1">
            {s.research_says.map((c) => (
              <li key={c.text}>
                {c.text} <Citations ns={c.citations} />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">{s.evidence_note}</p>
        </div>
        <details className="mt-3">
          <summary className="inline-flex min-h-target cursor-pointer items-center font-semibold text-primary underline">
            Where this comes from
          </summary>
          <SourceList />
        </details>
      </Card>
    </SourcesScope>
  );
}

function FollowUps({ r }: { r: BehaviorResult }) {
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const top = r.suggestions[0];
  async function save() {
    setProblem(null);
    try {
      await saveItem({
        kind: "answer",
        title: top.title,
        payload: {
          kind: "answer",
          evidence_label: top.evidence_label,
          mixed: top.mixed,
          short_answer: top.research_says[0]?.text ?? "",
          research_says: top.research_says,
          idea_for_class: [{ text: top.text, minutes: 5 }],
          watch_out: null,
          sources: top.sources,
          message: "",
          offer: "",
          disclaimer: r.disclaimer,
          content_last_updated: r.content_last_updated,
          query_id: null,
        },
      });
      setSaved(true);
    } catch (e) {
      setProblem(apiMessage(e));
    }
  }
  const go = (id: string) => {
    if (id === "build_activity") navigate("/activities", { on: top.title });
    else if (id === "plan_small_group") navigate("/plans");
    else if (id === "ask_followup")
      navigate("/ask", { r: startAsk(`What else can I try? ${top.title}`) });
    else void save();
  };
  return (
    <Card aria-labelledby="do-h" tone="tint" className="rh-rise">
      <h3 id="do-h" className="font-heading text-lg font-bold">
        Do something with this
      </h3>
      <div className="mt-3 flex flex-col gap-2">
        {r.follow_ups.map((f, i) => (
          <Button key={f.id} variant={i === 0 ? "primary" : "secondary"} onClick={() => go(f.id)}>
            {f.id === "save" && saved ? "Saved to My learning" : f.label}
          </Button>
        ))}
      </div>
      <p role="status" className="mt-2 text-sm">
        {problem ?? (saved ? "Saved. Find it under My learning." : "")}
      </p>
    </Card>
  );
}

export default function Behaviors() {
  const { query } = useLocation();
  const options = useAsync(getBehaviorOptions, "options");
  const [about, setAbout] = useState<About>("one_student");
  const [picked, setPicked] = useState<string[]>(() =>
    query.get("pick") ? [query.get("pick")!] : [],
  );
  const [other, setOther] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<BehaviorResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: string) =>
    setPicked((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX ? [...p, id] : p,
    );
  async function go() {
    setBusy(true);
    setError(null);
    try {
      setResult(
        await runBehaviors({ about, observed: picked, description: other ? text : undefined }),
      );
    } catch (e) {
      setResult(null);
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const chip = (on: boolean) =>
    `inline-flex min-h-target items-center gap-1 rounded-row px-4 text-left text-sm font-semibold ${
      on
        ? "bg-tint text-info shadow-[inset_0_0_0_2px_var(--color-primary)]"
        : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)] hover:bg-tint"
    }`;
  return (
    <>
      <TopBar>
        <p className="text-sm font-semibold text-muted">Reading behaviors</p>
      </TopBar>
      <PageHero title="What are they doing when they read?">
        <p className="max-w-xl">
          Tell me what you noticed. I’ll show you what is most likely behind that behavior, and one
          thing to try tomorrow.
        </p>
      </PageHero>
      <Card aria-labelledby="who-h" className="rh-rise">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
          className="flex flex-col gap-6"
        >
          <fieldset>
            <legend id="who-h" className="font-heading font-bold">
              1. Who is this about?
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {ABOUT.map((a) => (
                <label key={a.id} className={`${chip(about === a.id)} cursor-pointer`}>
                  <input
                    type="radio"
                    name="about"
                    className="sr-only"
                    checked={about === a.id}
                    onChange={() => setAbout(a.id)}
                  />
                  {about === a.id && <span aria-hidden="true">✓</span>}
                  {a.label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-sm text-muted">
              No names. Just tell me which, so the suggestion fits.
            </p>
          </fieldset>
          <fieldset>
            <legend className="font-heading font-bold">2. What did you actually see?</legend>
            <p className="text-sm text-muted">
              Pick up to {MAX} that match. These are the things teachers report most.
            </p>
            {options.error && <ErrorMessage onRetry={options.retry}>{options.error}</ErrorMessage>}
            <div className="mt-2 flex flex-wrap gap-2">
              {(options.data ?? []).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={picked.includes(o.id)}
                  onClick={() => toggle(o.id)}
                  className={chip(picked.includes(o.id))}
                >
                  {picked.includes(o.id) && <span aria-hidden="true">✓</span>}
                  {o.label}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={other}
                onClick={() => setOther((o) => !o)}
                className="inline-flex min-h-target items-center rounded-row border-2 border-dashed border-control px-4 text-sm font-semibold text-primary"
              >
                Other
              </button>
            </div>
            {other && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label htmlFor="own-words" className="sr-only">
                  Or describe it in your own words
                </label>
                <input
                  id="own-words"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={200}
                  placeholder="Or describe it in your own words…"
                  autoComplete="off"
                  className="min-h-target min-w-0 flex-1 rounded-row bg-surface px-3 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                />
                <VoiceButton onText={(t) => setText((x) => `${x} ${t}`.trim())} />
              </div>
            )}
            <p className="mt-2 text-sm text-muted">
              Please don’t type student names. Describe what you see.
            </p>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              icon="right"
              disabled={busy || (picked.length === 0 && !(other && text.trim()))}
            >
              Show me what to try
            </Button>
            <span className="text-sm text-muted">Takes a few seconds</span>
          </div>
        </form>
      </Card>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {busy && (
        <p role="status" className="text-muted">
          Looking through the research…
        </p>
      )}
      {result && (
        <section aria-labelledby="try-h" className="flex flex-col gap-[14px]">
          <h2 id="try-h" className="font-heading text-2xl font-extrabold">
            What to try{" "}
            <span className="text-sm font-normal text-muted">
              For {result.subject}, best bet first
            </span>
          </h2>
          <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
            <div className="flex flex-col gap-[14px]">
              {result.suggestions.map((s) => (
                <Suggestion key={s.behavior_id} s={s} />
              ))}
              {result.skipped.map((s) => (
                <Card key={s.behavior_id} as="article">
                  <p className="font-semibold">{s.label}</p>
                  <p className="text-sm text-muted">{s.message}</p>
                </Card>
              ))}
            </div>
            <div className="flex flex-col gap-[14px]">
              <FollowUps r={result} />
              <Card aria-labelledby="plain-h">
                <h3 id="plain-h" className="font-heading text-lg font-bold">
                  Worth saying plainly
                </h3>
                <p className="mt-2 text-sm">{result.plainly}</p>
              </Card>
            </div>
          </div>
          <div>
            <Button
              onClick={() => {
                setResult(null);
                setPicked([]);
                setText("");
              }}
            >
              Start over
            </Button>
          </div>
        </section>
      )}
      <p className="text-sm">
        Have specific words a child got wrong?{" "}
        <Link
          to="/teaching/stuck"
          className="inline-flex min-h-target items-center font-semibold text-primary underline"
        >
          Check a few words
        </Link>
      </p>
    </>
  );
}
