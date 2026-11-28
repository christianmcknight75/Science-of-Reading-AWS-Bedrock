import { useContext, useEffect, useState, type ReactNode } from "react";
import {
  getGroupNext,
  getRefresher,
  listPlans,
  type NextSuggestion,
  type PlanSummary,
  type Refresher,
} from "../api";
import { Link, PageTitle } from "../app/router";
import { TopBar } from "../app/Shell";
import { AskForm } from "../components/AskForm";
import { GroupMarker } from "../components/GroupMarker";
import { Icon } from "../components/Icon";
import { Mascot } from "../components/Mascot";
import { Citations, SourcesContext, SourcesScope } from "../components/Sources";
import { Badge, Card } from "../components/ui";
import { useGroupList } from "../lib/useGroupList";

const CHIPS: [string, string][] = [
  ["b and d mix-ups", "How do I help kids who mix up b and d?"],
  ["Blending CVC words", "How do I teach kindergartners to blend sounds into words?"],
  ["Fluency in 2nd grade", "What does research say about improving reading fluency?"],
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** One research quote a day: today's refresher (cited). Cached per day so Home does not ask the model every visit. */
const quoteKey = () => `rh-quote-${new Date().toISOString().slice(0, 10)}`;
function cachedQuote(): Refresher | null {
  try {
    const c = window.sessionStorage.getItem(quoteKey());
    return c ? (JSON.parse(c) as Refresher) : null;
  } catch {
    return null;
  }
}
function useQuote() {
  const [r, setR] = useState<Refresher | null>(cachedQuote);
  useEffect(() => {
    if (r) return;
    getRefresher().then(
      (x) => {
        setR(x);
        try {
          window.sessionStorage.setItem(quoteKey(), JSON.stringify(x));
        } catch {
          /* ignore */
        }
      },
      () => undefined, // the card simply stays away if the service is off
    );
  }, [r]);
  return r;
}

function Timeline() {
  const { groups } = useGroupList();
  const [next, setNext] = useState<Record<number, NextSuggestion>>({});
  const shown = (groups ?? []).slice(0, 3);
  const ids = shown.map((g) => g.id).join(",");
  useEffect(() => {
    shown.forEach((g) =>
      getGroupNext(g.id).then(
        (n) => setNext((m) => ({ ...m, [g.id]: n })),
        () => undefined,
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  return (
    <Card aria-labelledby="block" className="rh-rise">
      <h2 id="block" className="font-heading text-xl font-bold">
        Today’s reading block
      </h2>
      {groups && shown.length === 0 ? (
        <p className="mt-3 text-muted">
          Make a group and its next lesson shows up here.{" "}
          <Link to="/groups/new" className="font-semibold text-primary underline">
            Make a group
          </Link>
        </p>
      ) : (
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          {shown.map((g, i) => {
            const n = next[g.id];
            return (
              <li key={g.id} className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold tabular text-ink-soft">
                  {g.grade === "K" ? "Kindergarten" : `Grade ${g.grade}`}
                </span>
                <span className="flex items-center gap-2" aria-hidden="true">
                  <GroupMarker color={g.color} size={12} />
                  <span
                    className={`h-0.5 flex-1 ${i === shown.length - 1 ? "bg-transparent" : "bg-line"}`}
                  />
                </span>
                <Link
                  to={`/groups/${g.id}`}
                  className="inline-flex min-h-target items-center font-heading text-base font-bold hover:text-primary"
                >
                  {g.name}
                </Link>
                <span className="text-sm text-muted">
                  {n?.topic
                    ? `Next: ${n.topic.name.toLowerCase()}`
                    : n
                      ? "Covered every typical topic"
                      : "…"}
                </span>
                <span>
                  <Link
                    to="/plans/new"
                    query={{ group: String(g.id) }}
                    className="inline-flex min-h-target items-center rounded-full bg-info-bg px-3 text-sm font-bold text-info"
                  >
                    Plan it
                  </Link>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

function QuoteCard({ r }: { r: Refresher }) {
  const s = r.sources[0];
  return (
    <SourcesScope sources={r.sources} example={!!r.example}>
      <Card
        tone="navy"
        aria-labelledby="quote"
        className="rh-rise flex flex-col justify-between gap-4"
      >
        <div>
          <span
            aria-hidden="true"
            className="font-heading text-5xl font-extrabold leading-none text-butter"
          >
            “
          </span>
          <h2 id="quote" className="font-heading text-xl font-bold leading-snug">
            {r.explanation}
          </h2>
          <p className="mt-2 text-sm text-white/80">
            {s ? `Our summary of ${s.title}${s.page ? `, page ${s.page}` : ""}.` : ""}{" "}
            <Citations ns={r.citations} />
          </p>
        </div>
        <span>
          <ReadPassage />
        </span>
      </Card>
    </SourcesScope>
  );
}
function ReadPassage() {
  const c = useContext(SourcesContext);
  if (!c || !c.sources[0]) return null;
  return (
    <button
      type="button"
      onClick={() => c.open(c.sources[0].n)}
      aria-haspopup="dialog"
      className="inline-flex min-h-target items-center rounded-row bg-white/15 px-4 font-semibold text-white hover:bg-white/25"
    >
      Read the passage
    </button>
  );
}

function Tile({
  to,
  query,
  children,
  tone = "plain",
}: {
  to: string;
  query?: Record<string, string>;
  children: ReactNode;
  tone?: "plain" | "navy";
}) {
  return (
    <Link
      to={to}
      query={query}
      className={`rh-card rh-interactive rh-press flex min-h-[210px] flex-col justify-between gap-5 rounded-card p-5 ${tone === "navy" ? "bg-ink text-white" : "bg-surface text-ink"}`}
    >
      {children}
    </Link>
  );
}
const IconTile = ({ name, navy = false }: { name: string; navy?: boolean }) => (
  <span
    className={`inline-flex h-11 w-11 items-center justify-center rounded-tile ${navy ? "bg-butter text-ink" : "bg-tint-2 text-primary"}`}
  >
    <Icon name={name} />
  </span>
);

function Continue({ plans }: { plans: PlanSummary[] }) {
  if (plans.length === 0) return null;
  return (
    <Card aria-labelledby="continue" className="rh-rise">
      <h2 id="continue" className="sr-only">
        Continue where you left off
      </h2>
      <ul className="flex flex-col divide-y divide-line">
        {plans.slice(0, 2).map((p) => (
          <li key={p.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ok-bg text-ok">
              <Icon name="check" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{p.title}</span>
              <span className="text-sm text-muted">Saved lesson plan</span>
            </span>
            <Link
              to={`/plans/${p.id}`}
              className="inline-flex min-h-target items-center font-semibold text-primary underline"
            >
              Open
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Home() {
  const quote = useQuote();
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  useEffect(() => {
    listPlans().then(setPlans, () => setPlans([]));
  }, []);
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  return (
    <>
      <TopBar>
        <p className="font-heading text-xl font-bold leading-tight">{greeting()}</p>
        <p className="text-sm text-muted">{today}</p>
      </TopBar>

      <header className="rh-hero rh-rise relative min-h-[380px] overflow-hidden px-6 py-9 sm:px-11">
        <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold text-info">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber" />
          Answers only from approved research
        </span>
        <PageTitle className="mt-5 max-w-[520px] font-heading text-[clamp(2.5rem,5vw,4.1rem)] font-extrabold leading-[0.98] tracking-[-0.035em]">
          What are we teaching today?
        </PageTitle>
        <div className="mt-6">
          <AskForm id="home-ask" />
        </div>
        <ul aria-label="Ideas to ask about" className="mt-4 flex max-w-[560px] flex-wrap gap-2">
          {CHIPS.map(([label, q]) => (
            <li key={label}>
              <Link
                to="/ask"
                query={{ q }}
                className="inline-flex min-h-target items-center rounded-full bg-surface px-4 text-sm font-semibold text-info hover:bg-tint"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-ink-soft">
          Please don’t type student names. Describe what you see.
        </p>
        <div
          aria-hidden="true"
          className="no-print pointer-events-none absolute bottom-0 right-8 hidden md:block"
        >
          <div className="absolute -top-2 right-24 w-[200px] rounded-[18px_18px_18px_4px] bg-surface p-3 text-sm shadow-lift">
            Stuck on what to ask? Tap a topic below.
          </div>
          <div className="mt-20">
            <Mascot size={250} />
          </div>
        </div>
      </header>

      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Timeline />
        {quote && <QuoteCard r={quote} />}
      </div>

      <section aria-labelledby="make" className="rh-rise">
        <h2 id="make" className="mb-3 font-heading text-xl font-bold">
          Make something
        </h2>
        <div className="grid gap-[14px] sm:grid-cols-2 lg:grid-cols-4">
          <Tile to="/plans/new" tone="navy">
            <span className="flex items-start justify-between">
              <IconTile name="doc" navy />
              <span className="rounded-full bg-butter px-2.5 py-0.5 text-xs font-bold text-ink">
                New
              </span>
            </span>
            <span>
              <span className="block font-heading text-xl font-bold">Plan a lesson</span>
              <span className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
                {["I do", "We do", "You do"].map((t) => (
                  <span key={t} className="rounded-md bg-white/15 px-2 py-0.5">
                    {t}
                  </span>
                ))}
                <span className="rounded-md bg-butter px-2 py-0.5 text-ink">+ IEP</span>
              </span>
            </span>
          </Tile>
          <Tile to="/teaching/story">
            <span className="flex flex-col gap-4">
              <IconTile name="book" />
              <span className="text-lg leading-snug text-ink-soft">
                Sam has a <mark className="rh-quote">sh</mark>ip. The{" "}
                <mark className="rh-quote">sh</mark>ip is big.
              </span>
            </span>
            <span>
              <span className="block font-heading text-xl font-bold">Make a story</span>
              <span className="text-sm text-muted">Only sounds your class knows</span>
            </span>
          </Tile>
          <Tile to="/plans/new" query={{ template: "small_group_intervention" }}>
            <span className="flex flex-col gap-4">
              <IconTile name="users" />
              <span aria-hidden="true" className="flex gap-1">
                <span className="h-1.5 w-[20%] rounded-full bg-primary" />
                <span className="h-1.5 w-[50%] rounded-full bg-[#9DA6EE]" />
                <span className="h-1.5 w-[30%] rounded-full bg-tint-2" />
              </span>
              <span className="text-xs text-muted">3 min review, 8 min teach, 4 min practice</span>
            </span>
            <span>
              <span className="block font-heading text-xl font-bold">Small group</span>
              <span className="text-sm text-muted">A 15-minute routine for one skill</span>
            </span>
          </Tile>
          <Tile to="/teaching/stuck">
            <span className="flex flex-col gap-4">
              <IconTile name="help" />
              <span className="flex flex-wrap gap-1.5 text-xs font-semibold">
                <Badge tone="plain">Guesses from pictures</Badge>
                <Badge tone="plain">Skips endings</Badge>
              </span>
            </span>
            <span>
              <span className="block font-heading text-xl font-bold">Why is a kid stuck?</span>
              <span className="text-sm text-muted">Likely causes, what to try</span>
            </span>
          </Tile>
        </div>
      </section>

      <Continue plans={plans} />
    </>
  );
}
