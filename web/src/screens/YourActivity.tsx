import { useState } from "react";
import { getActivity, type KindSummary } from "../api";
import { Link, PageTitle, navigate, useLocation } from "../app/router";
import { TopBar } from "../app/Shell";
import { Icon } from "../components/Icon";
import { Badge, Card, ErrorMessage } from "../components/ui";
import { useAsync } from "../lib/useAsync";

type Kind = "questions" | "plans" | "activities";
const KINDS: { id: Kind; label: string; noun: string; prev: string }[] = [
  {
    id: "questions",
    label: "Questions asked",
    noun: "questions asked this month",
    prev: "questions",
  },
  { id: "plans", label: "Lesson plans made", noun: "lesson plans made this month", prev: "plans" },
  {
    id: "activities",
    label: "Activities run",
    noun: "activities run this month",
    prev: "activities",
  },
];

/** A weekly bar chart. Every bar carries its number, there is one hue (so colour-blind users lose
 *  nothing), the busiest week is also named in words, and a text summary and table sit under it
 *  for screen readers. */
function WeekChart({ data, noun }: { data: KindSummary; noun: string }) {
  const max = Math.max(1, ...data.weeks.map((w) => w.count));
  const top = data.weeks.reduce((a, w) => (w.count > a.count ? w : a), data.weeks[0]);
  return (
    <figure aria-labelledby="chart-summary" className="mt-4">
      <p id="chart-summary" className="sr-only">
        {data.summary}
      </p>
      <div
        aria-hidden="true"
        className="flex h-[220px] items-end gap-3 border-b border-line px-2 sm:gap-6"
      >
        {data.weeks.map((w) => {
          const busiest = w.label === top.label && w.count > 0;
          return (
            <div
              key={w.start}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="font-heading text-lg font-extrabold tabular">{w.count}</span>
              <span
                className={`w-full max-w-[60px] rounded-t-tile bg-primary ${busiest ? "" : "opacity-70"}`}
                style={{
                  height: `${Math.max(4, (w.count / max) * 160)}px`,
                  boxShadow: busiest ? "0 0 0 3px var(--color-ink)" : undefined,
                }}
              />
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="flex gap-3 px-2 pt-1 sm:gap-6">
        {data.weeks.map((w) => (
          <span key={w.start} className="flex-1 text-center text-xs text-muted">
            {w.label}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{noun} by week</caption>
        <thead>
          <tr>
            <th scope="col">Week</th>
            <th scope="col">Count</th>
          </tr>
        </thead>
        <tbody>
          {data.weeks.map((w) => (
            <tr key={w.start}>
              <th scope="row">{w.label}</th>
              <td>{w.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {top.count > 0 && (
        <figcaption className="mt-3 text-sm text-muted">
          Outlined bar: your busiest week, {top.label}. {data.note}
        </figcaption>
      )}
    </figure>
  );
}

export default function YourActivity() {
  const { query } = useLocation();
  const month = query.get("month") ?? undefined;
  const [kind, setKind] = useState<Kind>("questions");
  const { data, error, loading, retry } = useAsync(() => getActivity(month), month ?? "now");
  const k = KINDS.find((x) => x.id === kind)!;
  const go = (m: string | null) => m && navigate("/activity", { month: m });
  return (
    <>
      <TopBar>
        <p className="text-sm font-semibold text-muted">Your activity</p>
      </TopBar>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle className="font-heading text-[clamp(1.75rem,3vw,2.5rem)] font-extrabold leading-tight">
          {data?.label ?? "Your activity"}
        </PageTitle>
        <div className="flex gap-2" role="group" aria-label="Choose a month">
          <button
            type="button"
            aria-label="Previous month"
            disabled={!data}
            onClick={() => go(data?.previous_month ?? null)}
            className="inline-flex min-h-target min-w-target items-center justify-center rounded-row bg-surface shadow-[inset_0_0_0_1px_var(--color-control-border)] disabled:opacity-50"
          >
            <Icon name="left" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            disabled={!data?.next_month}
            onClick={() => go(data?.next_month ?? null)}
            className="inline-flex min-h-target min-w-target items-center justify-center rounded-row bg-surface shadow-[inset_0_0_0_1px_var(--color-control-border)] disabled:opacity-50"
          >
            <Icon name="right" />
          </button>
        </div>
      </div>
      <p role="note" className="flex items-start gap-2 rounded-card bg-tint p-4 text-info">
        <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0" />
        This counts what you did. It holds no student names, scores or progress, and nobody at your
        school or district sees it.
      </p>
      {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
      {loading && !error && (
        <p role="status" className="text-muted">
          Loading…
        </p>
      )}
      {data && (
        <>
          <Card aria-labelledby="chart-h">
            <h2 id="chart-h" className="sr-only">
              Weekly counts
            </h2>
            <div
              role="group"
              aria-label="What to count"
              className="inline-flex flex-wrap gap-1 rounded-row bg-tint-2 p-1"
            >
              {KINDS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={kind === x.id}
                  onClick={() => setKind(x.id)}
                  className={`min-h-target rounded-row px-4 text-[15px] font-semibold ${
                    kind === x.id
                      ? "bg-surface text-ink shadow-card"
                      : "text-ink-soft hover:bg-tint"
                  }`}
                >
                  {x.label}
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
              <p>
                <span className="font-heading text-5xl font-extrabold tabular">
                  {data[kind].total}
                </span>{" "}
                <span className="text-muted">{k.noun}</span>
              </p>
              <p className="text-sm text-muted tabular">{data[kind].previous_total} last month</p>
            </div>
            <WeekChart data={data[kind]} noun={k.noun} />
          </Card>
          <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card aria-labelledby="top-h">
              <h2 id="top-h" className="font-heading text-xl font-bold">
                What you asked about most
              </h2>
              <p className="text-sm text-muted">Across all {data.questions_total} questions</p>
              <ul className="mt-3 flex flex-col gap-2">
                {data.top_topics.map((t) => (
                  <li
                    key={t.label}
                    className="grid grid-cols-[minmax(0,9rem)_1fr_2rem] items-center gap-3"
                  >
                    <span className="text-sm">{t.label}</span>
                    <span aria-hidden="true" className="h-3 rounded-full bg-tint-2">
                      <span
                        className="block h-3 rounded-full bg-primary"
                        style={{
                          width: `${(t.count / Math.max(1, data.top_topics[0].count)) * 100}%`,
                        }}
                      />
                    </span>
                    <span className="text-right text-sm font-bold tabular">{t.count}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3">
                <Link
                  to="/learning/saved"
                  className="inline-flex min-h-target items-center font-semibold text-primary underline"
                >
                  Open your saved answers
                </Link>
              </p>
            </Card>
            <Card aria-labelledby="std-h">
              <h2 id="std-h" className="font-heading text-xl font-bold">
                Standards you touched
              </h2>
              {data.standards.length === 0 ? (
                <p className="mt-2 text-muted">No standards named in your plans yet.</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {data.standards.map((s) => (
                    <li key={s.code} className="flex justify-between gap-3 text-sm">
                      <span className="font-bold text-primary">{s.code}</span>
                      <span className="tabular">
                        {s.plans} {s.plans === 1 ? "plan" : "plans"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {data.nothing_yet.length > 0 && (
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-sm">Nothing yet this month on:</p>
                  <p className="mt-1 flex flex-wrap gap-2">
                    {data.nothing_yet.map((a) => (
                      <Badge key={a} tone="warn">
                        {a}
                      </Badge>
                    ))}
                  </p>
                  <p className="mt-2">
                    <Link
                      to="/plans"
                      className="inline-flex min-h-target items-center font-semibold text-primary underline"
                    >
                      Plan one of these
                    </Link>
                  </p>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
