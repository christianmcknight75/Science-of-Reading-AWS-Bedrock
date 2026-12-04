import { useEffect, useRef, useState } from "react";
import { getActivity, listPlans, type ActivityMonth, type PlanSummary } from "../api";
import { useAuth } from "../app/auth";
import { useHelper } from "../app/helper";
import { Link, PageTitle, navigate } from "../app/router";
import { TopBar } from "../app/Shell";
import { AskForm } from "../components/AskForm";
import { Icon } from "../components/Icon";
import { Mascot } from "../components/Mascot";
import { Card, LinkButton, Skeleton } from "../components/ui";
import { gradeName, useCurrentClass } from "../lib/currentClass";
import { startAsk } from "../lib/pendingAsk";
import { useOnboarding } from "../lib/useOnboarding";
import { useTopics } from "../lib/useTopics";

type Need = "plan" | "stuck" | "activity" | "research" | "other";
const NEEDS: { id: Need; label: string; icon: string }[] = [
  { id: "plan", label: "Planning a lesson", icon: "doc" },
  { id: "stuck", label: "A reader who is stuck", icon: "help" },
  { id: "activity", label: "An activity for class", icon: "book" },
  { id: "research", label: "What the research says", icon: "chat" },
];
interface Suggestion {
  label: string;
  go: () => void;
}

/** Step 2 of the picker: three suggested questions for the class that is set at the top. */
function suggestions(need: Need, topic: string): Suggestion[] {
  const ask = (q: string): Suggestion => ({
    label: q,
    go: () => navigate("/ask", { r: startAsk(q) }),
  });
  switch (need) {
    case "plan":
      return [
        ask(`How do I plan a ${topic} lesson?`),
        ask(`How long should each part of a ${topic} lesson be?`),
        ask(`What can children who finish early do during a ${topic} lesson?`),
      ];
    case "research":
      return [
        ask(`What does research say about teaching ${topic}?`),
        ask("How many minutes of phonics does a day need?"),
        ask("Is it OK to teach letter names and sounds together?"),
      ];
    case "stuck":
      return [
        {
          label: "They guess from the picture",
          go: () => navigate("/behaviors", { pick: "picture_guess" }),
        },
        {
          label: "They drop word endings",
          go: () => navigate("/behaviors", { pick: "ending_dropped" }),
        },
        {
          label: "They sound out every word",
          go: () => navigate("/behaviors", { pick: "sounds_each" }),
        },
      ];
    case "activity":
      return [
        {
          label: `A ${topic} sort game`,
          go: () => navigate("/activities", { on: topic, kind: "whole_class" }),
        },
        {
          label: "A partner activity",
          go: () => navigate("/activities", { on: topic, kind: "partner" }),
        },
        {
          label: "A decodable story",
          go: () => navigate("/teaching/story"),
        },
      ];
    default:
      return [];
  }
}

function Picker() {
  const { current } = useCurrentClass();
  const { name, byGrade } = useTopics();
  const helper = useHelper();
  const { user } = useAuth();
  const [need, setNeed] = useState<Need | null>(null);
  const [anotherTopic, setAnotherTopic] = useState(false);
  const [customTopic, setCustomTopic] = useState("");
  const [topicOpen, setTopicOpen] = useState(false);
  const [activeTopic, setActiveTopic] = useState(-1);
  const blurTimer = useRef<number | undefined>(undefined);
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "";
  const defaultTopic = current
    ? (current.working_on[0] ? name(current.grade, current.working_on[0]) : "phonics").toLowerCase()
    : "phonics";
  const topic = need === "plan" && anotherTopic ? customTopic.trim() : defaultTopic;
  const list = need ? suggestions(need, topic) : [];
  const topicOptions =
    (current ? byGrade?.[current.grade] : [])?.filter((t) =>
      t.name.toLowerCase().includes(customTopic.trim().toLowerCase()),
    ) ?? [];
  const showTopicOptions = topicOpen && topicOptions.length > 0;
  useEffect(() => {
    if (showTopicOptions && activeTopic >= 0) {
      document.getElementById(`lesson-topic-${activeTopic}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [activeTopic, showTopicOptions]);
  function chooseTopic(value: string) {
    setCustomTopic(value);
    setTopicOpen(false);
    setActiveTopic(-1);
  }
  return (
    <header className="rh-hero rh-rise relative overflow-hidden px-6 py-8 sm:px-9">
      <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold text-info">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber" />
        {firstName ? `Welcome back, ${firstName}` : "Every answer cites approved research"}
        {firstName && current ? `. Next up for ${current.name}: ${topic}` : ""}
      </span>
      <PageTitle className="mt-4 font-heading text-[clamp(2.2rem,4.5vw,3.5rem)] font-extrabold leading-[1] tracking-[-0.035em]">
        Let’s find what you need
      </PageTitle>
      <div className="mt-5 max-w-[640px]">
        <h2 id="need" className="font-heading text-base font-bold">
          1. What do you need help with?
        </h2>
        <div role="group" aria-labelledby="need" className="mt-2 flex flex-wrap gap-2">
          {NEEDS.map((n) => (
            <button
              key={n.id}
              type="button"
              aria-pressed={need === n.id}
              onClick={() => setNeed(n.id)}
              className={`inline-flex min-h-target items-center gap-2 rounded-row px-4 text-sm font-semibold ${
                need === n.id ? "bg-ink text-white" : "bg-surface text-ink hover:bg-tint"
              }`}
            >
              <Icon name={n.icon} className="h-4 w-4" />
              {n.label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={need === "other"}
            onClick={() => {
              setNeed("other");
              document.getElementById("home-ask")?.focus();
            }}
            className="inline-flex min-h-target items-center gap-2 rounded-row border-2 border-dashed border-sky-ink px-4 text-sm font-semibold text-sky-ink"
          >
            <Icon name="plus" className="h-4 w-4" />
            Other
          </button>
        </div>
        {need && need !== "other" ? (
          <>
            <h2 className="mt-5 font-heading text-base font-bold">
              2. Pick a question
              {current ? ` for ${gradeName(current.grade)} ${topic}` : ""}
            </h2>
            {need === "plan" && (
              <div className="mt-2">
                <button
                  type="button"
                  aria-expanded={anotherTopic}
                  onClick={() => setAnotherTopic((v) => !v)}
                  className="inline-flex min-h-target items-center rounded-row bg-surface px-4 text-sm font-semibold text-info hover:bg-tint"
                >
                  Another topic…
                </button>
                {anotherTopic && (
                  <div className="mt-2">
                    <label htmlFor="lesson-topic" className="block font-semibold">
                      Your topic
                    </label>
                    <input
                      id="lesson-topic"
                      value={customTopic}
                      onChange={(e) => {
                        setCustomTopic(e.target.value);
                        setActiveTopic(-1);
                        setTopicOpen(true);
                      }}
                      onFocus={() => {
                        window.clearTimeout(blurTimer.current);
                        setTopicOpen(true);
                      }}
                      onBlur={() => {
                        // Let a click on a question finish before removing the list above it.
                        blurTimer.current = window.setTimeout(() => {
                          setTopicOpen(false);
                          setActiveTopic(-1);
                        }, 150);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowDown" && topicOptions.length) {
                          e.preventDefault();
                          setTopicOpen(true);
                          setActiveTopic((i) => Math.min(i + 1, topicOptions.length - 1));
                        } else if (e.key === "ArrowUp" && topicOptions.length) {
                          e.preventDefault();
                          setTopicOpen(true);
                          setActiveTopic((i) => Math.max(i - 1, 0));
                        } else if (e.key === "Enter" && showTopicOptions && activeTopic >= 0) {
                          e.preventDefault();
                          chooseTopic(topicOptions[activeTopic].name);
                        } else if (e.key === "Escape" && topicOpen) {
                          e.preventDefault();
                          setTopicOpen(false);
                          setActiveTopic(-1);
                        }
                      }}
                      role="combobox"
                      aria-autocomplete="list"
                      aria-expanded={showTopicOptions}
                      aria-controls={showTopicOptions ? "lesson-topic-options" : undefined}
                      aria-activedescendant={
                        showTopicOptions && activeTopic >= 0
                          ? `lesson-topic-${activeTopic}`
                          : undefined
                      }
                      maxLength={80}
                      className="mt-1 block min-h-target w-full rounded-row border border-control bg-surface px-4 font-normal text-ink shadow-sm"
                      placeholder="Enter a reading topic"
                    />
                    {showTopicOptions && (
                      <div className="mt-2 rounded-card bg-surface p-2 shadow-lift">
                        <p className="px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted">
                          Suggested topics
                        </p>
                        <ul
                          id="lesson-topic-options"
                          role="listbox"
                          aria-label="Suggested topics"
                          className="max-h-60 overflow-y-auto"
                        >
                          {topicOptions.map((t, i) => (
                            <li
                              key={t.id}
                              id={`lesson-topic-${i}`}
                              role="option"
                              aria-selected={i === activeTopic}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => chooseTopic(t.name)}
                              onMouseEnter={() => setActiveTopic(i)}
                              className={`flex min-h-target cursor-pointer items-center rounded-row px-3 py-2 text-sm font-semibold ${i === activeTopic ? "bg-tint text-primary" : "text-ink hover:bg-tint"}`}
                            >
                              {t.name}
                            </li>
                          ))}
                        </ul>
                        <p className="border-t border-line px-3 pt-2 text-xs text-muted">
                          Or type your own reading topic.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            <ul className="mt-2 flex flex-wrap gap-2">
              {(!anotherTopic || need !== "plan" || topic ? list : []).map((s) => (
                <li key={s.label}>
                  <button
                    type="button"
                    onClick={s.go}
                    className="inline-flex min-h-target items-center rounded-row bg-surface px-4 text-left text-sm font-semibold text-info hover:bg-tint"
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-5 inline-flex min-h-target items-center rounded-row bg-surface/70 px-4 text-sm font-semibold text-info">
            <Icon name="plus" className="mr-2 h-4 w-4" />
            Pick one above and {helper.name} will suggest questions for your class
          </p>
        )}
        <div className="mt-5">
          <AskForm
            id="home-ask"
            label="Or write your own question"
            placeholder="Or write your own question…"
          />
        </div>
        <p aria-hidden="true" className="mt-3 text-sm text-ink-soft">
          Please don’t type student names. Describe what you see.
        </p>
      </div>
      <div
        aria-hidden="true"
        className="no-print pointer-events-none absolute bottom-0 right-8 hidden lg:block"
      >
        {!showTopicOptions && (
          <div className="absolute -top-2 right-24 w-[190px] rounded-[18px_18px_18px_4px] bg-surface p-3 text-sm shadow-lift">
            Stuck on what to ask? Pick a topic on the left.
          </div>
        )}
        <div className="mt-20">
          <Mascot size={230} />
        </div>
      </div>
    </header>
  );
}

function SetupBanner() {
  const { onboarding } = useOnboarding();
  if (!onboarding || onboarding.banner !== "finish_setup") return null;
  const left = onboarding.steps.filter((s) => !s.done).map((s) => s.label.toLowerCase());
  return (
    <div
      role="note"
      className="rh-rise flex flex-wrap items-center justify-between gap-3 rounded-card bg-notice-bg px-5 py-3 text-notice-text"
    >
      <p className="text-[15px]">
        <strong>Finish setting up.</strong> Still to do: {left.join(", ")}.{" "}
        <span className="tabular">
          {onboarding.done_count} of {onboarding.total} done.
        </span>
      </p>
      <LinkButton to="/setup" variant="primary">
        Finish setup
      </LinkButton>
    </div>
  );
}

function Tile({
  to,
  icon,
  title,
  text,
  navy = false,
}: {
  to: string;
  icon: string;
  title: string;
  text: string;
  navy?: boolean;
}) {
  return (
    <Link
      to={to}
      className={`rh-card rh-interactive rh-press flex min-h-[190px] flex-col justify-between gap-5 rounded-card p-5 ${navy ? "bg-ink text-white" : "bg-surface text-ink"}`}
    >
      <span
        className={`inline-flex h-11 w-11 items-center justify-center rounded-tile ${navy ? "bg-butter text-ink" : "bg-tint-2 text-primary"}`}
      >
        <Icon name={icon} />
      </span>
      <span>
        <span className="block font-heading text-xl font-bold">{title}</span>
        <span className={`mt-1 block text-sm ${navy ? "text-white/85" : "text-muted"}`}>
          {text}
        </span>
      </span>
    </Link>
  );
}

function Continue({ plans, loading }: { plans: PlanSummary[]; loading: boolean }) {
  return (
    <Card aria-labelledby="continue" className="rh-rise">
      <h2 id="continue" className="font-heading text-xl font-bold">
        Pick up where you left off
      </h2>
      {loading ? (
        <div className="mt-3 flex flex-col gap-3" role="status" aria-label="Loading lesson plans">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : plans.length === 0 ? (
        <p className="mt-3 text-muted">
          Your plans show up here.{" "}
          <Link to="/plans" className="font-semibold text-primary underline">
            Plan a lesson
          </Link>
        </p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {plans.slice(0, 3).map((p) => (
            <li key={p.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ok-bg text-ok">
                <Icon name="check" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{p.title}</span>
                <span className="text-sm text-muted">Saved lesson plan, ready to print</span>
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
      )}
    </Card>
  );
}

function ThisMonth({ m, loading }: { m: ActivityMonth | null; loading: boolean }) {
  return (
    <Card aria-labelledby="month" className="rh-rise">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="month" className="font-heading text-xl font-bold">
          This month
        </h2>
        <Link
          to="/activity"
          className="inline-flex min-h-target items-center text-sm font-semibold text-primary underline"
        >
          See details
        </Link>
      </div>
      {loading ? (
        <div className="mt-3 grid grid-cols-3 gap-3" role="status" aria-label="Loading activity">
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <Skeleton className="h-9 w-16" />
              <Skeleton className="mt-1 h-3 w-20" />
            </div>
          ))}
        </div>
      ) : m ? (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-3">
            {[
              [m.plans.total, "plans made"],
              [m.activities.total, "activities run"],
              [m.standards.length, "standards covered"],
            ].map(([n, label]) => (
              <div key={label}>
                <dd className="font-heading text-3xl font-extrabold tabular">{n}</dd>
                <dt className="text-xs text-muted">{label}</dt>
              </div>
            ))}
          </dl>
          {m.nothing_yet.length > 0 && (
            <p className="mt-3 text-sm text-ink-soft">
              Nothing yet this month on: {m.nothing_yet.join(", ")}.
            </p>
          )}
        </>
      ) : null}
      <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
        Counts what you planned and ran. No student names, scores or progress are stored.
      </p>
    </Card>
  );
}

export default function Home() {
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  const [month, setMonth] = useState<ActivityMonth | null>(null);
  const [monthLoading, setMonthLoading] = useState(true);
  useEffect(() => {
    listPlans().then(setPlans, () => setPlans([]));
    getActivity().then(
      (m) => {
        setMonth(m);
        setMonthLoading(false);
      },
      () => setMonthLoading(false),
    );
  }, []);
  return (
    <>
      <TopBar>
        <p className="text-sm font-semibold text-muted">Home</p>
      </TopBar>
      <SetupBanner />
      <Picker />
      <section aria-labelledby="start" className="rh-rise">
        <h2 id="start" className="mb-3 font-heading text-xl font-bold">
          Start something
        </h2>
        <div className="grid gap-[14px] md:grid-cols-3">
          <Tile
            to="/plans"
            icon="doc"
            navy
            title="Plan a lesson"
            text="Upload your template. Draft it with me, or check what you wrote."
          />
          <Tile
            to="/activities"
            icon="book"
            title="Build a class activity"
            text="Something you and the students do together, using only sounds they know."
          />
          <Tile
            to="/behaviors"
            icon="help"
            title="Reading behaviors"
            text="Describe the reading, or how the class is doing, and get next steps."
          />
        </div>
      </section>
      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Continue plans={plans ?? []} loading={plans === null} />
        <ThisMonth m={month} loading={monthLoading} />
      </div>
    </>
  );
}
