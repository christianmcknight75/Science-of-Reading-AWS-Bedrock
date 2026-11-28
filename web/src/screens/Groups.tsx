import { useState } from "react";
import type { Grade, Group } from "../api";
import { Link, PageTitle } from "../app/router";
import { TopBar } from "../app/Shell";
import { GroupMarker, colorHex } from "../components/GroupMarker";
import { Icon } from "../components/Icon";
import { ErrorMessage, LinkButton } from "../components/ui";
import { gradeLabel, useTopics } from "../lib/useTopics";
import { useGroupList } from "../lib/useGroupList";

const FILTERS: (Grade | "all")[] = ["all", "K", "1", "2", "3"];

function used(g: Group) {
  const days = Math.floor((Date.now() - new Date(g.updated_at).getTime()) / 86400000);
  return days <= 0 ? "Used today" : days === 1 ? "Used yesterday" : `Used ${days} days ago`;
}

export default function Groups() {
  const { groups, error, reload } = useGroupList();
  const { name } = useTopics();
  const [grade, setGrade] = useState<Grade | "all">("all");
  const shown = (groups ?? []).filter((g) => grade === "all" || g.grade === grade);
  return (
    <>
      <TopBar>
        <PageTitle className="font-heading text-2xl font-bold leading-tight">My groups</PageTitle>
        <p className="text-sm text-muted">
          Folders for the kids you teach: a whole class, a reading group or an intervention group.
        </p>
      </TopBar>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by grade" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={grade === f}
              onClick={() => setGrade(f)}
              className={`min-h-target rounded-full px-4 text-sm font-semibold ${
                grade === f
                  ? "bg-ink text-white"
                  : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)] hover:bg-tint"
              }`}
            >
              {f === "all" ? "All grades" : gradeLabel(f)}
            </button>
          ))}
        </div>
        <LinkButton to="/groups/new" variant="primary" icon="plus">
          New group
        </LinkButton>
      </div>
      {error && <ErrorMessage onRetry={reload}>We could not load your groups.</ErrorMessage>}
      {groups === null && !error && (
        <p role="status" className="text-muted">
          Loading your groups…
        </p>
      )}
      <ul className="grid gap-[14px] sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((g) => (
          <li key={g.id} className="rh-rise">
            <Link
              to={`/groups/${g.id}`}
              className="rh-card rh-interactive rh-press flex h-full flex-col gap-4 overflow-hidden rounded-card bg-surface p-5 pt-6"
              style={{ boxShadow: `inset 0 5px 0 ${colorHex(g.color)}, var(--shadow-card)` }}
            >
              <span className="flex items-start gap-3">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-tile bg-tint text-primary">
                  <Icon name="folder" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-heading text-xl font-extrabold leading-tight tracking-[-0.02em]">
                    {g.name}
                  </span>
                  <span className="text-sm text-muted">{gradeLabel(g.grade)}</span>
                </span>
                <GroupMarker color={g.color} size={14} />
              </span>
              <span className="flex flex-wrap gap-1.5">
                {g.focus_skills.slice(0, 3).map((k) => (
                  <span
                    key={k}
                    className="rounded-md bg-tint-2 px-2 py-1 text-xs font-semibold text-ink-soft"
                  >
                    {name(g.grade, k)}
                  </span>
                ))}
              </span>
              <span className="mt-auto flex items-center justify-between border-t border-line pt-3 text-sm text-muted">
                <span className="tabular">
                  {g.item_count === 1 ? "1 saved item" : `${g.item_count} saved items`}
                </span>
                <span>{used(g)}</span>
              </span>
            </Link>
          </li>
        ))}
        <li>
          <Link
            to="/groups/new"
            className="flex h-full min-h-[190px] flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-control p-5 text-center text-primary"
          >
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-tile bg-tint">
              <Icon name="plus" />
            </span>
            <span className="font-heading font-bold">New group</span>
            <span className="text-sm text-muted">Pick a grade, get topic ideas</span>
          </Link>
        </li>
      </ul>
      <p className="text-sm text-muted">
        Group names describe sets of kids. Please don’t use student names.
      </p>
    </>
  );
}
