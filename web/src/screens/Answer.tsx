import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ApiError,
  askStream,
  getLibraryTopics,
  OFFER,
  sendFeedback,
  type AskResult,
  type LibraryTopic,
} from "../api";
import { Link, navigate, useLocation } from "../app/router";
import { TopBar } from "../app/Shell";
import { AskForm } from "../components/AskForm";
import { AskLink } from "../components/AskLink";
import { EvidenceLabel } from "../components/EvidenceLabel";
import { Icon } from "../components/Icon";
import { LibraryUpdated } from "../components/LibraryUpdated";
import { Mascot } from "../components/Mascot";
import { PageHero } from "../components/PageHero";
import { ReadAloud } from "../components/ReadAloud";
import { SaveToGroup } from "../components/SaveToGroup";
import { Citations, SourceList, SourcesScope } from "../components/Sources";
import {
  Badge,
  BackLink,
  Button,
  Card,
  ErrorMessage,
  ExampleChip,
  LinkButton,
} from "../components/ui";
import { finishAsk, pendingText, savedAnswer } from "../lib/pendingAsk";

export function LoadingState({ stages }: { stages?: string[] }) {
  const steps = stages?.length
    ? stages
    : ["Reading your question", "Searching the research library"];
  const prefersReduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <div
      role="status"
      aria-live="polite"
      className="rh-card flex flex-col items-start gap-4 rounded-card bg-surface p-8"
    >
      <Mascot state="thinking" size={80} />
      <ul className="flex flex-col gap-2">
        {steps.map((msg, i) => {
          const isLast = i === steps.length - 1;
          return (
            <li key={msg} className="flex items-center gap-2 text-[15px]">
              {isLast ? (
                <span
                  aria-hidden="true"
                  className={`inline-block h-4 w-4 shrink-0 rounded-full border-2 border-primary border-t-transparent ${
                    prefersReduced ? "" : "animate-spin"
                  }`}
                />
              ) : (
                <Icon name="check" className="h-4 w-4 shrink-0 text-ok" />
              )}
              <span className={isLast ? "font-semibold" : "text-muted"}>{msg}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted">
        Every sentence is checked against a source before it's shown.
      </p>
    </div>
  );
}

const NON_ANSWER: Record<string, string> = {
  no_research: "I didn’t find research on that in our library, so I won’t guess.",
  insufficient: "I found related research, but not enough to answer without guessing.",
  out_of_scope: "That’s outside what I can help with.",
  unavailable: "Reading Helper is resting right now.",
};

/** What the badge on a refusal says. Icon plus words, never color alone. */
const REFUSAL: Record<string, string> = {
  no_research: "Not answered: nothing in the library",
  insufficient: "Not answered: not enough support",
  out_of_scope: "Not answered: outside my scope",
  unavailable: "Not answered: resting",
};

const TIPS = [
  "Describe what the kids do, not a program’s name.",
  "Name the skill: blending, spelling, reading aloud…",
];

/** No research found (and the other honest non-answers): worried Wren, topics we do cover, tips. */
export function NoResearch({ a, q }: { a: AskResult; q: string }) {
  const [topics, setTopics] = useState<LibraryTopic[]>([]);
  useEffect(() => {
    getLibraryTopics(q).then(setTopics, () => setTopics([]));
  }, [q]);
  const lead = a.kind === "no_research" ? a.offer || OFFER : a.message;
  return (
    <>
      <PageHero
        eyebrow={q ? `You asked: “${q}”` : undefined}
        title={NON_ANSWER[a.kind] ?? NON_ANSWER.no_research}
        aside={<Mascot state="nothing" size={170} />}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span data-testid="refusal-badge" className="inline-flex items-center gap-1.5">
            <Icon name="alert" className="h-4 w-4" />
            <Badge tone="plain">{REFUSAL[a.kind] ?? REFUSAL.no_research}</Badge>
          </span>
          {a.example && <ExampleChip />}
        </div>
        <p className="max-w-xl md:pr-40">{lead}</p>
      </PageHero>
      <div className="grid gap-[14px] md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card aria-labelledby="try-these" className="rh-rise">
          <h2 id="try-these" className="font-heading text-xl font-bold">
            Try one of these
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {topics.map((t) => (
              <li key={t.id}>
                <AskLink
                  text={t.ask}
                  className="inline-flex min-h-target items-center rounded-full bg-surface px-4 font-semibold text-info shadow-[inset_0_0_0_1px_var(--color-control-border)] hover:bg-tint"
                >
                  {t.title}
                </AskLink>
              </li>
            ))}
          </ul>
        </Card>
        <Card aria-labelledby="ask-differently" className="rh-rise">
          <h2 id="ask-differently" className="font-heading text-xl font-bold">
            Ask a different way
          </h2>
          <ul className="mt-3 flex list-disc flex-col gap-2 pl-5">
            {TIPS.map((t) => (
              <li key={t}>{t}</li>
            ))}
            <li className="list-none -ml-5">
              <Link
                to="/library"
                className="inline-flex min-h-target items-center font-semibold text-primary underline"
              >
                Browse the research library to see what’s covered
              </Link>
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}

function Feedback({ queryId }: { queryId: number | null }) {
  const [rating, setRating] = useState<string | null>(null);
  async function pick(r: "worked" | "so-so" | "stuck") {
    setRating(r);
    try {
      await sendFeedback({ rating: r, query_id: queryId });
    } catch {
      /* feedback is optional; never block the teacher */
    }
  }
  const opts = [
    ["worked", "It worked"],
    ["so-so", "So-so"],
    ["stuck", "Still stuck"],
  ] as const;
  return (
    <Card aria-labelledby="tried" className="no-print rh-rise">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tried" className="font-heading text-lg font-bold">
          Tried it? How did it go?
        </h2>
        <div role="group" aria-labelledby="tried" className="flex flex-wrap gap-2">
          {opts.map(([k, label]) => (
            <Button
              key={k}
              aria-pressed={rating === k}
              onClick={() => pick(k)}
              variant={rating === k ? "primary" : "secondary"}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <p role="status" className="mt-2 text-sm text-muted">
        {rating
          ? "Thanks. This only helps us improve the answers; it is not about you or your students."
          : ""}
      </p>
    </Card>
  );
}

export function AnswerBody({ a, q }: { a: AskResult; q: string }) {
  const totalMin = a.idea_for_class.reduce((n, s) => n + s.minutes, 0);
  const research = useMemo(() => a.research_says.filter((c) => !c.from_training), [a]);
  const fromTraining = useMemo(() => a.research_says.filter((c) => c.from_training), [a]);
  const speech = useMemo(
    () =>
      [
        `How sure: ${a.evidence_label}.`,
        ...(research.length
          ? research.map((c) => c.text)
          : fromTraining.length
            ? []
            : [a.short_answer]),
        ...(fromTraining.length ? ["From your training.", ...fromTraining.map((c) => c.text)] : []),
        a.idea_for_class.length ? "Idea for your class." : "",
        ...a.idea_for_class.map((s, i) => `Step ${i + 1}. ${s.text}`),
      ]
        .filter(Boolean)
        .join(" "),
    [a, research, fromTraining],
  );
  return (
    <SourcesScope sources={a.sources} example={!!a.example}>
      <PageHero
        eyebrow="You asked"
        title={q ? `“${q}”` : "Your answer"}
        actions={
          <>
            <ReadAloud text={speech} label="Listen to this answer" natural />
            <SaveToGroup
              kind="answer"
              title={q.length > 100 ? `${q.slice(0, 97)}…` : q}
              payload={a}
            />
          </>
        }
      >
        {a.example && <ExampleChip />}
      </PageHero>
      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex flex-col gap-[14px]">
          <Card aria-labelledby="research-says" className="rh-rise">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 id="research-says" className="m-0">
                <Badge tone="ink">Research says</Badge>
              </h2>
              <EvidenceLabel label={a.evidence_label} mixed={a.mixed} />
            </div>
            {a.research_says.length > 0 ? (
              <>
                {research.length > 0 && (
                  <p className="mt-4 font-heading text-lg font-semibold leading-relaxed tracking-[-0.01em]">
                    {research.map((c, i) => (
                      <span key={c.text}>
                        {i > 0 && " "}
                        {c.text} <Citations ns={c.citations} />
                      </span>
                    ))}
                  </p>
                )}
                {fromTraining.length > 0 && (
                  <div
                    className="mt-4 rounded-row bg-ok-bg p-4"
                    role="group"
                    aria-labelledby="from-your-training"
                  >
                    <h3 id="from-your-training" className="m-0">
                      <Badge tone="ok">From your training</Badge>
                    </h3>
                    <p className="mt-2 text-ink">
                      {fromTraining.map((c, i) => (
                        <span key={c.text}>
                          {i > 0 && " "}
                          {c.text} <Citations ns={c.citations} />
                        </span>
                      ))}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      This comes from your own file, not from research, so it does not change how
                      sure we are.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <p className="mt-4 font-heading text-lg font-bold leading-snug tracking-[-0.01em] sm:text-xl">
                {a.short_answer}
              </p>
            )}
            {a.watch_out && (
              <div className="mt-4 rounded-row bg-warn-bg p-4 text-warn">
                <h3 className="flex items-center gap-2 font-heading font-bold">
                  <Icon name="alert" /> Watch out for this myth
                </h3>
                <p className="mt-1">
                  <strong>Myth:</strong> {a.watch_out.myth} <strong>Instead:</strong>{" "}
                  {a.watch_out.correction} <Citations ns={a.watch_out.citations} />
                </p>
              </div>
            )}
          </Card>

          {a.idea_for_class.length > 0 && (
            <Card aria-labelledby="idea" tone="navy" className="rh-rise">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="idea" className="font-heading text-xl font-bold">
                  Idea for your class, {totalMin} minutes
                </h2>
                <span className="text-sm text-white/80">
                  Our suggestion, based on the research above
                </span>
              </div>
              <ol className="mt-3 flex list-decimal flex-col gap-2 pl-6">
                {a.idea_for_class.map((s) => (
                  <li key={s.text}>
                    {s.text}{" "}
                    <span className="whitespace-nowrap text-sm text-white/80">
                      ({s.minutes} min)
                    </span>
                  </li>
                ))}
              </ol>
              <div className="no-print mt-4 flex flex-wrap items-center gap-2">
                <Button
                  variant="butter"
                  icon="board"
                  onClick={() =>
                    navigate("/board", {
                      mode: "steps",
                      title: "Idea for your class",
                      s: a.idea_for_class.map((s) => s.text).join("|"),
                    })
                  }
                >
                  Show on the class board
                </Button>
                <LinkButton
                  to="/plans/new"
                  query={{ skill: q.slice(0, 80) }}
                  icon="doc"
                  className="!bg-white/15 !text-white hover:!bg-white/25"
                >
                  Add to a lesson plan
                </LinkButton>
                <LinkButton
                  to="/activities"
                  query={{ on: q.slice(0, 40).replace(/\s\S*$/, "") }}
                  icon="book"
                  className="!bg-white/15 !text-white hover:!bg-white/25"
                >
                  Make this a class activity
                </LinkButton>
                <Button
                  icon="print"
                  className="!bg-white/15 !text-white !shadow-none hover:!bg-white/25"
                  onClick={() => window.print()}
                >
                  Print this idea
                </Button>
              </div>
            </Card>
          )}
          <Feedback queryId={a.query_id} />
        </div>

        <div className="flex flex-col gap-[14px]">
          <SourceList />
          <p className="rounded-card border border-dashed border-control p-4 text-sm text-muted">
            <strong className="text-ink">How we made this answer.</strong> Searched the approved
            sources, {a.sources.length} matched. Every sentence is checked against a source.{" "}
            <LibraryUpdated />.
          </p>
          <details className="rounded-card bg-surface p-4 text-sm shadow-card">
            <summary className="inline-flex min-h-target cursor-pointer items-center font-semibold">
              How “very sure” is decided
            </summary>
            <p className="text-muted">
              Counted by rule, not guessed. Two or more guides or reviews that agree is Very sure,
              one good study is Fairly sure, thin or mixed is Not sure yet. A source that disagrees
              lowers it. When nothing matches we say so instead of answering.
            </p>
          </details>
          <details className="rounded-card bg-surface p-4 text-sm shadow-card">
            <summary className="inline-flex min-h-target cursor-pointer items-center font-semibold">
              How sources are chosen
            </summary>
            <p className="text-muted">
              Peer-reviewed work from the last ten years, plus a short list of foundational federal
              documents kept regardless of age and labelled as such. Nothing is pulled from the open
              web.
            </p>
          </details>
        </div>
      </div>
    </SourcesScope>
  );
}

type AskState =
  | { phase: "idle" }
  | { phase: "loading"; stages: string[] }
  | { phase: "error"; message: string; stages: string[] }
  | { phase: "done"; data: AskResult };

type AskAction =
  | { type: "start" }
  | { type: "progress"; message: string }
  | { type: "done"; data: AskResult }
  | { type: "error"; message: string }
  | { type: "reset" };

function askReducer(state: AskState, action: AskAction): AskState {
  switch (action.type) {
    case "start":
      return { phase: "loading", stages: [] };
    case "progress":
      if (state.phase !== "loading") return state;
      return { ...state, stages: [...state.stages, action.message] };
    case "done":
      return { phase: "done", data: action.data };
    case "error":
      return {
        phase: "error",
        message: action.message,
        stages: state.phase === "loading" ? state.stages : [],
      };
    case "reset":
      return { phase: "idle" };
  }
}

export default function Answer() {
  const { query } = useLocation();
  const rid = query.get("r") ?? "";
  const legacy = query.has("q");
  useEffect(() => {
    if (legacy) window.location.replace("#/ask?note=privacy");
  }, [legacy]);

  const text = rid ? pendingText(rid) : null;
  const cached = rid ? savedAnswer(rid) : null;
  const known = !legacy && (text !== null || cached !== null);

  const [state, dispatch] = useReducer(askReducer, { phase: "idle" });
  // tick increments when the teacher hits "Try again"
  const [tick, setTick] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!known) return;
    if (cached) {
      dispatch({ type: "done", data: cached });
      return;
    }
    if (text === null) {
      dispatch({ type: "error", message: "Please ask a question." });
      return;
    }

    dispatch({ type: "start" });
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    askStream(
      { question: text },
      (_, message) => dispatch({ type: "progress", message }),
      ctrl.signal,
    )
      .then((a) => {
        finishAsk(rid, a);
        dispatch({ type: "done", data: a });
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        dispatch({
          type: "error",
          message:
            e instanceof ApiError
              ? e.message
              : "Something went wrong. Please try again in a moment.",
        });
      });

    return () => {
      ctrl.abort();
    };
  }, [known, rid, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const loading = state.phase === "loading";
  const error = state.phase === "error" ? state.message : null;
  const data = state.phase === "done" ? state.data : null;
  const stages = state.phase === "loading" ? state.stages : [];
  const retry = () => {
    dispatch({ type: "reset" });
    setTick((t) => t + 1);
  };

  return (
    <>
      <TopBar>
        <BackLink to="/">Home</BackLink>
      </TopBar>
      {!known && (
        <PageHero title="Ask the research">
          <p className="mb-4">
            Ask about teaching reading in kindergarten through grade 3. Every answer is checked
            against approved sources.
          </p>
          {(rid || legacy || query.get("note") === "privacy") && (
            <p role="note" className="mb-4 rounded-row bg-notice-bg p-3 text-notice-text">
              For privacy, questions are not kept in the address bar or browser history. Please ask
              again.
            </p>
          )}
          <AskForm id="ask-here" />
        </PageHero>
      )}
      <div aria-live="polite" className="flex flex-col gap-[14px]">
        {known && loading && (
          <>
            <PageHero eyebrow="Your question" title="Looking through the research" />
            <LoadingState stages={stages} />
          </>
        )}
        {known && error && (
          <>
            <PageHero eyebrow="Your question" title="I could not get an answer" />
            <ErrorMessage onRetry={retry}>{error}</ErrorMessage>
          </>
        )}
        {known && data && data.kind !== "answer" && <NoResearch a={data} q={data.question} />}
        {known && data && data.kind === "answer" && <AnswerBody a={data} q={data.question} />}
      </div>
      {known && data && (
        <div className="no-print">
          <p className="mb-2 font-semibold">Ask another question</p>
          <AskForm id="ask-another" />
        </div>
      )}
    </>
  );
}
