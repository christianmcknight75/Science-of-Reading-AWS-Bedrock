import { Link, PageTitle } from "../app/router";
import { TopBar } from "../app/Shell";
import { GroupMarker } from "../components/GroupMarker";
import { Icon } from "../components/Icon";
import { Badge, Button, Card, ErrorMessage, LinkButton, Skeleton } from "../components/ui";
import { gradeName, useCurrentClass } from "../lib/currentClass";
import { readersText, supportText } from "../lib/supports";
import { useGroupList } from "../lib/useGroupList";
import { useTopics } from "../lib/useTopics";

/** My classes: pick the class you are planning for. Answers, plans and activities are written for it. */
export default function Groups() {
  const { groups, error, reload } = useGroupList();
  const { current, setCurrent } = useCurrentClass();
  const { name } = useTopics();
  return (
    <>
      <TopBar>
        <PageTitle className="font-heading text-3xl font-extrabold leading-tight">
          My classes
        </PageTitle>
        <p className="max-w-xl text-sm text-muted">
          Pick the class you are planning for. Answers, plans and activities are written for
          whichever class is set here.
        </p>
      </TopBar>
      <p
        role="note"
        className="flex items-start gap-2 rounded-card bg-surface p-4 text-sm text-ink-soft shadow-card"
      >
        <Icon name="users" className="mt-0.5 h-5 w-5 shrink-0" />A class here is a group and what it
        is working on. No student names, scores or records are stored, so these counts are only used
        to pick the right supports. A count under 3 is shown as “a few” and never kept.
      </p>
      {error && <ErrorMessage onRetry={reload}>We could not load your classes.</ErrorMessage>}
      {groups === null && !error && (
        <ul className="flex flex-col gap-[14px]" aria-label="Loading classes">
          {[0, 1].map((i) => (
            <li key={i}>
              <div className="rounded-card bg-surface p-5 shadow-card">
                <Skeleton className="h-7 w-48" />
                <Skeleton className="mt-2 h-4 w-32" />
                <Skeleton className="mt-4 h-9 w-36" />
              </div>
            </li>
          ))}
        </ul>
      )}
      {groups !== null && groups.length === 0 && !error && (
        <div className="rounded-card bg-surface p-8 text-center shadow-card">
          <p className="font-heading text-xl font-bold">No classes yet</p>
          <p className="mt-2 text-muted">Add your first class to get started.</p>
          <div className="mt-4">
            <LinkButton to="/classes/new" icon="plus" variant="primary">
              Add your first class
            </LinkButton>
          </div>
        </div>
      )}
      <ul className="flex flex-col gap-[14px]">
        {(groups ?? []).map((g) => {
          const inUse = current?.id === g.id;
          const readers = readersText(g);
          return (
            <li key={g.id} className="rh-rise">
              <Card
                as="article"
                className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-start sm:justify-between"
                aria-labelledby={`class-${g.id}`}
              >
                <div className="min-w-0 flex-1">
                  <h2
                    id={`class-${g.id}`}
                    className="flex flex-wrap items-center gap-2 font-heading text-2xl font-extrabold tracking-[-0.02em]"
                  >
                    <GroupMarker color={g.color} size={14} />
                    {g.name}
                    {inUse && <Badge tone="ink">Answers use this class</Badge>}
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {[gradeName(g.grade), g.schedule_label, readers].filter(Boolean).join(" · ")}
                  </p>
                  {g.working_on.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-muted">
                        Working on
                      </p>
                      <ul className="mt-1 flex flex-wrap gap-1.5">
                        {g.working_on.map((k) => (
                          <li
                            key={k}
                            className="inline-flex min-h-10 max-w-full items-center rounded-full bg-tint-2 px-3 py-2 text-sm font-semibold leading-tight text-info"
                            title={name(g.grade, k)}
                          >
                            {name(g.grade, k)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {g.supports.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-muted">
                        Supports to build in
                      </p>
                      <ul className="mt-1 flex flex-wrap gap-1.5">
                        {g.supports.map((s) => (
                          <li
                            key={s.label}
                            className="rounded-full bg-notice-bg px-2.5 py-1 text-sm font-semibold text-notice-text"
                          >
                            {supportText(s)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <div className="flex w-full flex-col items-stretch gap-1 sm:w-auto sm:min-w-[170px]">
                  {inUse ? (
                    <Button aria-pressed="true" className="bg-tint-2 text-info" disabled>
                      In use
                    </Button>
                  ) : (
                    <Button variant="primary" onClick={() => setCurrent(g.id)}>
                      Use this class
                    </Button>
                  )}
                  <Link
                    to="/plans"
                    query={{ group: String(g.id) }}
                    className="inline-flex min-h-target items-center justify-center font-semibold text-primary underline"
                  >
                    Plan for this class
                  </Link>
                  <Link
                    to={`/classes/${g.id}`}
                    className="inline-flex min-h-target items-center justify-center font-semibold text-primary underline"
                  >
                    Open history and plans
                  </Link>
                  <Link
                    to={`/classes/${g.id}/edit`}
                    className="inline-flex min-h-target items-center justify-center font-semibold text-ink-soft underline"
                  >
                    Edit details
                  </Link>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <div>
        <LinkButton to="/classes/new" icon="plus">
          Add a class
        </LinkButton>
      </div>
    </>
  );
}
