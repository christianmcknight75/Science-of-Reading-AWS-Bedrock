import { useState } from "react";
import { ApiError, diagnoseMistakes, type MistakePair, type MistakeResult } from "../api";
import { TopBar } from "../app/Shell";
import { EvidenceLabel } from "../components/EvidenceLabel";
import { PageHero } from "../components/PageHero";
import { Citations, SourceList, SourcesScope } from "../components/Sources";
import {
  BackLink,
  Badge,
  Button,
  Card,
  ErrorMessage,
  ExampleChip,
  LinkButton,
} from "../components/ui";

// Symptom chips: each fills in an example word-and-what-was-said that you can change to the real words.
const SYMPTOMS: { label: string; pair: MistakePair }[] = [
  { label: "Guesses from pictures", pair: { word: "pony", said: "horse" } },
  { label: "Skips word endings", pair: { word: "jumped", said: "jump" } },
  { label: "Mixes up sounds", pair: { word: "bit", said: "bat" } },
  { label: "Drops a first sound", pair: { word: "stop", said: "top" } },
  { label: "Reads “sh” as “s”", pair: { word: "ship", said: "sip" } },
];

export default function Stuck() {
  const [rows, setRows] = useState<MistakePair[]>([{ word: "", said: "" }]);
  const [result, setResult] = useState<MistakeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (i: number, k: keyof MistakePair, v: string) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const filled = rows.filter((r) => r.word.trim() && r.said.trim());
  const on = (p: MistakePair) => rows.some((r) => r.word === p.word && r.said === p.said);
  function toggle(p: MistakePair) {
    const kept = rows.filter(
      (r) => !(r.word === p.word && r.said === p.said) && (r.word || r.said),
    );
    setRows(
      on(p)
        ? kept.length
          ? kept
          : [{ word: "", said: "" }]
        : [...rows.filter((r) => r.word || r.said), p],
    );
  }

  async function find() {
    setBusy(true);
    setError(null);
    try {
      setResult(await diagnoseMistakes(filled));
    } catch (e) {
      setResult(null);
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TopBar>
        <BackLink to="/">Home</BackLink>
      </TopBar>
      <PageHero title="Why is a kid stuck?">
        <p>Pick what you see when they read. Describe the reading, not the child.</p>
        <ul aria-label="What you see" className="mt-4 flex flex-wrap gap-2">
          {SYMPTOMS.map((s) => (
            <li key={s.label}>
              <button
                type="button"
                aria-pressed={on(s.pair)}
                onClick={() => toggle(s.pair)}
                className={`min-h-target rounded-full px-4 text-sm font-semibold ${on(s.pair) ? "bg-ink text-white" : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-border)] hover:bg-tint"}`}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      </PageHero>

      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex flex-col gap-[14px]">
          <Card aria-labelledby="mistakes" className="rh-rise">
            <h2 id="mistakes" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
              What happened
            </h2>
            <p className="mt-1 text-sm text-muted">
              Change the example to the real word and what the child said. No names needed.
            </p>
            <form
              className="mt-4 flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (filled.length) void find();
              }}
            >
              {rows.map((r, i) => (
                <fieldset key={i} className="grid gap-3 sm:grid-cols-2">
                  <legend className="mb-1 font-semibold">Mistake {i + 1}</legend>
                  {(["word", "said"] as const).map((k) => (
                    <div key={k}>
                      <label htmlFor={`${k}${i}`} className="block text-sm">
                        {k === "word" ? "The word" : "What they said"}
                      </label>
                      <input
                        id={`${k}${i}`}
                        value={r[k]}
                        onChange={(e) => set(i, k, e.target.value)}
                        maxLength={30}
                        autoComplete="off"
                        className="min-h-target w-full rounded-row bg-surface px-3 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                      />
                    </div>
                  ))}
                </fieldset>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" disabled={!filled.length || busy}>
                  {busy ? "Looking…" : "Find the skill"}
                </Button>
                <Button icon="plus" onClick={() => setRows([...rows, { word: "", said: "" }])}>
                  Add another mistake
                </Button>
              </div>
            </form>
          </Card>

          <div aria-live="polite" className="flex flex-col gap-[14px]">
            {error && <ErrorMessage onRetry={() => void find()}>{error}</ErrorMessage>}
            {result?.kind === "no_match" && (
              <Card aria-labelledby="nomatch" className="rh-rise">
                <Badge tone="plain">No research found</Badge>
                <h2 id="nomatch" className="mt-2 font-heading text-xl font-bold">
                  We can&apos;t tell yet
                </h2>
                <p className="mt-2">{result.message}</p>
              </Card>
            )}
            {result?.kind === "match" && (
              <SourcesScope sources={result.sources} example={!!result.example}>
                <div className="flex items-baseline justify-between px-1">
                  <h2 className="font-heading text-xl font-extrabold tracking-[-0.02em]">
                    Likely reasons
                  </h2>
                  <span className="text-sm text-muted">Most likely first</span>
                </div>
                <Card aria-labelledby="going-on" className="rh-rise">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 id="going-on" className="font-heading text-lg font-bold">
                      {result.pattern}
                    </h3>
                    <span className="flex items-center gap-2">
                      {result.example && <ExampleChip />}
                      <Badge tone={result.evidence_label === "Very sure" ? "info" : "warn"}>
                        {result.evidence_label}
                      </Badge>
                    </span>
                  </div>
                  <div className="mt-2">
                    <EvidenceLabel label={result.evidence_label} />
                  </div>
                  <p className="mt-2 text-muted">
                    Skill to work on: {result.skill}{" "}
                    <Citations ns={result.sources.map((s) => s.n)} />
                  </p>
                  <p className="mt-1 text-sm text-muted">{result.evidence_note}</p>
                  {result.try_it && (
                    <p className="mt-3">
                      <strong>Try:</strong> {result.try_it.text}{" "}
                      <span className="text-sm text-muted">
                        ({result.try_it.minutes} min, our suggestion)
                      </span>
                    </p>
                  )}
                  {result.also_watch && (
                    <p className="mt-2 text-sm text-muted">{result.also_watch}</p>
                  )}
                </Card>
                <SourceList />
              </SourcesScope>
            )}
          </div>
        </div>

        <Card aria-labelledby="know" className="rh-rise">
          <h2 id="know" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
            Good to know
          </h2>
          <p className="mt-2">
            These are reasons the research links to what you see. They are not a diagnosis.
          </p>
          <p className="mt-2 text-info">
            Questions about a child’s placement, tier or IEP belong with your school team.
          </p>
          <div className="mt-4">
            <LinkButton
              to="/plans/new"
              query={{
                template: "small_group_intervention",
                skill: result?.kind === "match" ? result.skill.slice(0, 80) : undefined,
              }}
              variant="primary"
              icon="plus"
              className="w-full"
            >
              Plan a small group for this
            </LinkButton>
          </div>
        </Card>
      </div>
    </>
  );
}
