import { listPlans, type PlanSummary } from "../api";
import { Link } from "../app/router";
import { TopBar } from "../app/Shell";
import { EvidenceLabel } from "../components/EvidenceLabel";
import { Icon } from "../components/Icon";
import { PageHero } from "../components/PageHero";
import { Card, ErrorMessage, LinkButton } from "../components/ui";
import { useAsync } from "../lib/useAsync";
import { gradeLabel } from "../lib/useTopics";

/** Every lesson plan you've saved. */
export default function Plans() {
  const { data, error, loading, retry } = useAsync(() => listPlans(), "plans");
  return (
    <>
      <TopBar />
      <PageHero
        title="Lesson plans"
        actions={
          <LinkButton to="/plans/new" variant="primary" icon="plus">
            Plan a lesson
          </LinkButton>
        }
      >
        <p>
          Plans you’ve saved. Each one shows which steps come from research and which are our
          suggestions.
        </p>
      </PageHero>
      {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
      {loading && (
        <p role="status" className="text-muted">
          Loading your plans…
        </p>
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
