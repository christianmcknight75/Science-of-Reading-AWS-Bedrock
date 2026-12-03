import { listPlans, type PlanSummary } from "../api";
import { Link, PageTitle } from "../app/router";
import { TopBar } from "../app/Shell";
import { EvidenceLabel } from "../components/EvidenceLabel";
import { Icon } from "../components/Icon";
import { SHOWCASE } from "../api/showcase";
import { SchoolTemplate } from "../components/SchoolTemplate";
import { Card, ErrorMessage, Skeleton } from "../components/ui";
import { useAsync } from "../lib/useAsync";
import { gradeLabel } from "../lib/useTopics";

/** Every lesson plan you've saved. */
export default function Plans() {
  const { data, error, loading, retry } = useAsync(() => listPlans(), "plans");
  return (
    <>
      <TopBar />
      <PageTitle className="font-heading text-3xl font-extrabold leading-tight">
        Lesson plans
      </PageTitle>
      {!SHOWCASE && <SchoolTemplate />}
      <section aria-labelledby="what-h" className="rh-rise">
        <h2 id="what-h" className="mb-2 font-heading text-lg font-bold">
          What should I do with it?
        </h2>
        <div className="grid gap-[14px] sm:grid-cols-2">
          <Link
            to="/plans/new"
            className="rh-card rh-interactive rh-press flex min-h-[110px] flex-col justify-center rounded-card bg-ink p-5 text-white"
          >
            <span className="font-heading text-xl font-bold">Draft it with me</span>
            <span className="text-sm text-white/85">
              I fill every section, you edit. Research-backed parts are marked.
            </span>
          </Link>
          <Link
            to="/plans/check"
            className="rh-card rh-interactive rh-press flex min-h-[110px] flex-col justify-center rounded-card bg-surface p-5"
          >
            <span className="font-heading text-xl font-bold">Check what I wrote</span>
            <span className="text-sm text-muted">
              You paste your plan, I note what the research supports and what to look at.
            </span>
          </Link>
        </div>
      </section>
      <h2 className="font-heading text-2xl font-extrabold">Your saved lesson plans</h2>
      {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
      {loading && (
        <div className="flex flex-col gap-3" role="status" aria-label="Loading plans">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="flex items-center gap-4 rounded-card bg-surface p-5 shadow-card"
            >
              <Skeleton className="h-11 w-11 rounded-tile" />
              <div className="flex-1">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="mt-1 h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      )}
      {data && data.length === 0 && (
        <Card className="rh-rise">
          <p>
            You haven’t saved a lesson plan yet.{" "}
            <Link to="/plans/new" className="font-semibold text-primary underline">
              Plan a lesson
            </Link>
          </p>
        </Card>
      )}
      <ul className="flex flex-col gap-[14px]">
        {(data ?? []).map((p: PlanSummary) => (
          <li key={p.id}>
            <Card as="div" className="rh-rise flex flex-wrap items-center gap-4" interactive>
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-tile bg-tint text-primary">
                <Icon name="doc" />
              </span>
              <span className="min-w-0 flex-1">
                <Link
                  to={`/plans/${p.id}`}
                  className="inline-flex min-h-target items-center font-heading text-lg font-bold hover:text-primary"
                >
                  {p.title}
                </Link>
                <span className="text-sm text-muted">
                  {gradeLabel(p.grade)}, {p.template_id.replace(/_/g, " ")}
                </span>
              </span>
              <EvidenceLabel label={p.evidence_label} />
              <Link
                to={`/plans/${p.id}`}
                className="inline-flex min-h-target items-center font-semibold text-primary underline"
              >
                Open
              </Link>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
