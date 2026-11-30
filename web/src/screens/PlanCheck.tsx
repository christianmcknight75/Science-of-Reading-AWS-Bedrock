import { useState } from "react";
import { checkMine, type MineResult } from "../api";
import { PageTitle } from "../app/router";
import { TopBar } from "../app/Shell";
import { EvidenceLabel } from "../components/EvidenceLabel";
import { Field, inputClass } from "../components/Field";
import { Icon } from "../components/Icon";
import { Citations, SourceList, SourcesScope } from "../components/Sources";
import { BackLink, Badge, Button, Card, ErrorMessage } from "../components/ui";
import { apiMessage } from "../lib/apiMessage";
import { useCurrentClass } from "../lib/currentClass";

const STATUS = {
  pass: { tone: "ok", word: "Looks covered", icon: "check" },
  warning: { tone: "warn", word: "Look at this", icon: "alert" },
  missing: { tone: "warn", word: "Missing", icon: "alert" },
} as const;

/** "Check what I wrote": paste your own plan. Nothing here rates you. */
export default function PlanCheck() {
  const { current } = useCurrentClass();
  const [text, setText] = useState("");
  const [result, setResult] = useState<MineResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      setResult(await checkMine(text, current?.grade));
    } catch (e) {
      setResult(null);
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <TopBar>
        <BackLink to="/plans">Lesson plans</BackLink>
      </TopBar>
      <Card className="rh-rise">
        <PageTitle className="font-heading text-3xl font-extrabold" title="Check what I wrote">
          Check what I wrote
        </PageTitle>
        <p className="mt-1 max-w-2xl text-muted">
          Paste your plan. I’ll note what the research supports and what to look at. I never rate
          you or your teaching.
        </p>
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          <Field
            id="mine-text"
            label="Your lesson plan"
            hint="Please take out any student names first. A line with a name is not checked."
            error={error ?? undefined}
          >
            <textarea
              id="mine-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={12}
              maxLength={6000}
              aria-describedby="mine-text-hint"
              className={`${inputClass(error ?? undefined)} py-3`}
            />
          </Field>
          <div>
            <Button
              type="submit"
              variant="primary"
              icon="check"
              disabled={busy || text.trim().length < 20}
            >
              Check my plan
            </Button>
          </div>
        </form>
      </Card>
      {busy && (
        <p role="status" className="text-muted">
          Reading your plan…
        </p>
      )}
      {result && (
        <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <Card aria-labelledby="claims-h" className="rh-rise">
            <h2 id="claims-h" className="font-heading text-xl font-bold">
              Research claims in your plan
            </h2>
            <p className="mt-1 text-sm text-muted">{result.claims_note}</p>
            <ul className="mt-3 flex flex-col gap-4">
              {result.claims.map((c) => (
                <li key={c.sentence}>
                  <SourcesScope sources={c.sources} example={false}>
                    <blockquote className="rounded-row bg-bg p-3">
                      You wrote: “{c.sentence}”
                    </blockquote>
                    <div className="mt-2">
                      <EvidenceLabel label={c.evidence_label} mixed={c.mixed} />
                    </div>
                    {c.research_says.map((r) => (
                      <p key={r.text} className="mt-1">
                        <span className="font-bold">Research says: </span>
                        {r.text} <Citations ns={r.citations} />
                      </p>
                    ))}
                    <p className="mt-1 text-sm text-muted">{c.message}</p>
                    {c.sources.length > 0 && (
                      <details>
                        <summary className="inline-flex min-h-target cursor-pointer items-center font-semibold text-primary underline">
                          Where this comes from
                        </summary>
                        <SourceList />
                      </details>
                    )}
                  </SourcesScope>
                </li>
              ))}
            </ul>
          </Card>
          <Card aria-labelledby="check-h" className="rh-rise">
            <h2 id="check-h" className="font-heading text-lg font-bold">
              Lesson design check
            </h2>
            <p className="text-sm text-muted">Notes on the plan, not on you</p>
            <ul className="mt-3 flex flex-col gap-3">
              {result.checklist.items.map((i) => {
                const st = STATUS[i.status];
                return (
                  <li key={i.id} className="flex gap-3">
                    <Icon name={st.icon} className="mt-0.5 h-5 w-5 shrink-0" />
                    <span>
                      <span className="font-semibold">{i.label}</span>{" "}
                      <Badge tone={st.tone}>{st.word}</Badge>
                      <span className="block text-sm text-muted">{i.fix}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-muted">{result.checklist.note}</p>
          </Card>
        </div>
      )}
      {error && !result && <ErrorMessage>{error}</ErrorMessage>}
    </>
  );
}
