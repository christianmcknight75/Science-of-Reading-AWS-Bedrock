import { useRef, useState } from "react";
import {
  getGroup,
  getGroupNext,
  putGroupSkills,
  updateGroupItem,
  type GroupDetail,
  type GroupItem,
  type Outcome,
  type SkillStatus,
} from "../api";
import { Link } from "../app/router";
import { TopBar } from "../app/Shell";
import { GroupMarker } from "../components/GroupMarker";
import { Icon } from "../components/Icon";
import { PageHero } from "../components/PageHero";
import { BackLink, Badge, Card, ErrorMessage, LinkButton } from "../components/ui";
import { apiMessage } from "../lib/apiMessage";
import { groupsChanged } from "../lib/useGroupList";
import { useAsync } from "../lib/useAsync";
import { gradeLabel, useTopics } from "../lib/useTopics";

const TABS = [
  ["all", "Everything"],
  ["lesson_plan", "Plans"],
  ["story", "Stories"],
  ["answer", "Saved answers"],
  ["activity", "Activities"],
] as const;
const ICON: Record<GroupItem["item_type"], string> = {
  lesson_plan: "doc",
  story: "book",
  answer: "chat",
  activity: "book",
};
const OUTCOMES: { value: Outcome | ""; label: string }[] = [
  { value: "", label: "Not rated" },
  { value: "worked", label: "It worked" },
  { value: "so_so", label: "So-so" },
  { value: "not_yet", label: "Not yet" },
];
const STATUS: { value: SkillStatus; label: string }[] = [
  { value: "taught", label: "Taught" },
  { value: "in_progress", label: "In progress" },
  { value: "not_yet", label: "Not yet" },
];
const OUTCOME_TONE = { worked: "ok", so_so: "warn", not_yet: "plain" } as const;

function dayLabel(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "Today";
  return `${d.toLocaleDateString("en-US", { month: "short" })} ${d.getDate()}`;
}
const itemTo = (i: GroupItem) =>
  i.item_type === "lesson_plan" ? `/plans/${i.item_id}` : `/saved/${i.item_id}`;

export default function Group({ id }: { id: number }) {
  const g = useAsync(() => getGroup(id), `g${id}`);
  const next = useAsync(() => getGroupNext(id), `n${id}`);
  const { byGrade, name } = useTopics();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("all");
  const [error, setError] = useState<string | null>(null);
  const skillDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (g.loading)
    return (
      <p role="status" className="p-4">
        Loading the class…
      </p>
    );
  if (g.error || !g.data)
    return (
      <>
        <TopBar>
          <BackLink to="/classes">My classes</BackLink>
        </TopBar>
        <ErrorMessage onRetry={g.retry}>{g.error ?? "We couldn't find that class."}</ErrorMessage>
      </>
    );
  const group: GroupDetail = g.data;
  const items = group.items.filter((i) => tab === "all" || i.item_type === tab);
  const status = new Map(group.skills.map((s) => [s.skill_key, s.status]));
  const topics = byGrade?.[group.grade] ?? [];

  async function setOutcome(item: GroupItem, outcome: Outcome | "") {
    setError(null);
    try {
      await updateGroupItem(id, item.id, { outcome: outcome || null, note: item.note });
      g.retry();
      next.retry();
    } catch (e) {
      setError(apiMessage(e));
    }
  }
  function setSkill(key: string, st: SkillStatus) {
    setError(null);
    const merged = new Map(status);
    merged.set(key, st);
    if (skillDebounce.current) clearTimeout(skillDebounce.current);
    skillDebounce.current = setTimeout(async () => {
      try {
        await putGroupSkills(
          id,
          [...merged].map(([skill_key, s]) => ({ skill_key, status: s })),
        );
        g.retry();
        next.retry();
        groupsChanged();
      } catch (e) {
        setError(apiMessage(e));
      }
    }, 400);
  }
  const n = next.data;
  return (
    <>
      <TopBar>
        <BackLink to="/classes">My classes</BackLink>
      </TopBar>
      <PageHero
        eyebrow={
          <span className="inline-flex items-center gap-2">
            <GroupMarker color={group.color} size={12} /> {gradeLabel(group.grade)} class
          </span>
        }
        title={group.name}
        actions={
          <>
            <LinkButton to="/teaching/story" query={{ group: String(id) }} icon="book">
              New story
            </LinkButton>
            <LinkButton to="/plans/new" query={{ group: String(id) }} variant="primary" icon="plus">
              New lesson for this class
            </LinkButton>
          </>
        }
      >
        <ul aria-label="Focus topics" className="flex flex-wrap gap-2">
          {group.focus_skills.map((k) => (
            <li
              key={k}
              className="inline-flex min-h-10 max-w-full items-center rounded-full bg-surface px-3 py-2 text-sm font-semibold leading-tight text-info"
            >
              {name(group.grade, k).split(" (")[0]}
            </li>
          ))}
          <li>
            <Link
              to={`/classes/${id}/edit`}
              className="inline-flex min-h-target items-center px-2 text-sm font-semibold text-ink-soft underline"
            >
              Edit details
            </Link>
          </li>
        </ul>
      </PageHero>

      <Card
        tone="navy"
        aria-labelledby="next-lesson"
        className="rh-rise flex flex-wrap items-center justify-between gap-4"
      >
        <div className="min-w-0 max-w-2xl">
          <p className="text-sm font-semibold text-butter">Suggested next lesson</p>
          <h2
            id="next-lesson"
            className="mt-1 font-heading text-2xl font-extrabold leading-tight tracking-[-0.02em]"
          >
            {n
              ? n.topic
                ? n.topic.name
                : "Every typical topic is covered"
              : "Looking at what you’ve taught…"}
          </h2>
          <p className="mt-2 text-white/85">{n?.reason}</p>
        </div>
        {n?.topic && (
          <LinkButton
            to="/plans/new"
            query={{ group: String(id), skill: n.topic.name }}
            variant="butter"
          >
            Build this lesson
          </LinkButton>
        )}
      </Card>
      {error && <ErrorMessage>{error}</ErrorMessage>}

      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Card aria-labelledby="used" className="rh-rise">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="used" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
              Used with this class
            </h2>
            <div role="tablist" aria-label="What to show" className="flex flex-wrap gap-1">
              {TABS.map(([k, label]) => (
                <button
                  key={k}
                  role="tab"
                  type="button"
                  id={`tab-${k}`}
                  aria-selected={tab === k}
                  aria-controls="used-panel"
                  tabIndex={tab === k ? 0 : -1}
                  onClick={() => setTab(k)}
                  onKeyDown={(e) => {
                    const i = TABS.findIndex((t) => t[0] === k);
                    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
                    if (to >= 0) {
                      const t = TABS[(to + TABS.length) % TABS.length][0];
                      setTab(t);
                      requestAnimationFrame(() => document.getElementById(`tab-${t}`)?.focus());
                    }
                  }}
                  className={`min-h-target rounded-full px-4 text-sm font-semibold ${tab === k ? "bg-ink text-white" : "text-ink-soft hover:bg-tint"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div role="tabpanel" id="used-panel" aria-labelledby={`tab-${tab}`} className="mt-3">
            {items.length === 0 ? (
              <p className="py-4 text-muted">
                Nothing here yet. Plans, stories and answers you save to this class show up here.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {items.map((it) => (
                  <li key={it.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <span className="w-14 text-sm tabular text-muted">{dayLabel(it.used_on)}</span>
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-tile bg-tint text-primary">
                      <Icon name={ICON[it.item_type]} />
                    </span>
                    <Link
                      to={itemTo(it)}
                      className="inline-flex min-h-target min-w-[8rem] flex-1 items-center font-semibold hover:text-primary"
                    >
                      {it.title}
                    </Link>
                    {it.outcome ? (
                      <Badge tone={OUTCOME_TONE[it.outcome]}>
                        {OUTCOMES.find((o) => o.value === it.outcome)?.label}
                      </Badge>
                    ) : (
                      it.item_type === "answer" && <Badge>Saved answer</Badge>
                    )}
                    <label className="flex max-w-full items-center gap-2 text-sm">
                      <span className="sr-only">How did “{it.title}” go?</span>
                      <select
                        value={it.outcome ?? ""}
                        onChange={(e) => setOutcome(it, e.target.value as Outcome | "")}
                        className="min-h-target max-w-full rounded-row bg-surface px-2 text-sm shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                      >
                        {OUTCOMES.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card aria-labelledby="skills" className="rh-rise">
          <h2 id="skills" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
            Skills
          </h2>
          <p className="mt-1 text-sm text-muted">
            What you’ve taught this class. Change any label yourself. These are typical topics for
            the grade, not the standards.
          </p>
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {topics.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 flex-1">{t.name.split(" (")[0]}</span>
                <label>
                  <span className="sr-only">Status of {t.name}</span>
                  <select
                    value={status.get(t.id) ?? "not_yet"}
                    onChange={(e) => setSkill(t.id, e.target.value as SkillStatus)}
                    className={`min-h-target rounded-full px-3 text-sm font-bold ${
                      status.get(t.id) === "taught"
                        ? "bg-ok-bg text-ok"
                        : status.get(t.id) === "in_progress"
                          ? "bg-info-bg text-info"
                          : "bg-tint-2 text-ink-soft"
                    }`}
                  >
                    {STATUS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
