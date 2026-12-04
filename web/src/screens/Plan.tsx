import { useEffect, useState } from "react";
import {
  checkPlan,
  draftLessonPlan,
  exportPlanDocx,
  getGroup,
  getPlan,
  listTemplates,
  listSchoolTemplates,
  updatePlan,
  type CheckResult,
  type LessonPlan,
  type LessonTemplate,
  type PlanSection,
} from "../api";
import { navigate } from "../app/router";
import { TopBar } from "../app/Shell";
import { Icon } from "../components/Icon";
import { PageHero } from "../components/PageHero";
import { ReadAloud } from "../components/ReadAloud";
import { Citations, SourceList, SourcesScope } from "../components/Sources";
import { BackLink, Badge, Button, Card, ErrorMessage, ExampleChip } from "../components/ui";
import { apiMessage } from "../lib/apiMessage";
import { groupsChanged } from "../lib/useGroupList";
import { useAsync } from "../lib/useAsync";
import { gradeLabel } from "../lib/useTopics";

const NUMBER_TONE = [
  "bg-ok-bg text-ok",
  "bg-tint text-info",
  "bg-warn-bg text-warn",
  "bg-[#FFE3DA] text-[#8A2A10]",
  "bg-tint-2 text-ink-soft",
];

function StepCard({
  n,
  s,
  research,
  onSave,
  locked,
}: {
  n: number;
  s: PlanSection;
  research: PlanSection[];
  onSave: (id: string, text: string) => Promise<string | null>;
  locked: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(s.text);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    const e = await onSave(s.id, text);
    if (e) setErr(e);
    else {
      setErr(null);
      setEditing(false);
    }
  }
  return (
    <li className="flex gap-3">
      <span
        aria-hidden="true"
        className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-row font-heading text-lg font-extrabold ${NUMBER_TONE[(n - 1) % NUMBER_TONE.length]}`}
      >
        {n}
      </span>
      <Card as="article" aria-labelledby={`step-${s.id}`} className="rh-rise min-w-0 flex-1 !p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3
            id={`step-${s.id}`}
            tabIndex={-1}
            className="scroll-mt-24 font-heading text-lg font-bold tracking-[-0.01em] outline-offset-4"
          >
            <span className="sr-only">Step {n}: </span>
            {s.heading}
          </h3>
          {s.minutes ? (
            <span className="text-sm font-semibold tabular text-muted">{s.minutes} min</span>
          ) : null}
        </div>
        {research.map((r) => (
          <div key={r.id} className="mt-3 rounded-row bg-info-bg p-3 text-info">
            <p className="text-ink">
              <Badge tone="ink">Research says</Badge> {r.text} <Citations ns={r.citations} />
            </p>
          </div>
        ))}
        {editing ? (
          <div className="mt-3">
            <label htmlFor={`edit-${s.id}`} className="sr-only">
              Edit {s.heading}
            </label>
            <textarea
              id={`edit-${s.id}`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              maxLength={s.max_edit_length ?? 1500}
              aria-invalid={err ? true : undefined}
              className="w-full rounded-row bg-surface p-3 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
            />
            {err && (
              <p role="alert" className="mt-1 font-semibold text-warn">
                {err}
              </p>
            )}
            <div className="mt-2 flex gap-2">
              <Button variant="primary" onClick={save}>
                Save step
              </Button>
              <Button
                onClick={() => {
                  setEditing(false);
                  setText(s.text);
                  setErr(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <>
            {s.text ? (
              <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed">{s.text}</p>
            ) : (
              <p className="mt-2 text-muted">Nothing here yet. Add your own.</p>
            )}
            {s.say_this && (
              <div className="mt-3 rounded-row bg-warm p-3">
                <p className="flex items-center justify-between gap-3 text-xs font-bold uppercase tracking-wide text-notice-text">
                  <span>Say this</span>
                  <ReadAloud text={s.say_this} label="Hear it" />
                </p>
                <p className="mt-1 text-[15px] leading-relaxed">“{s.say_this}”</p>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone="plain">Idea for your class</Badge>
              {!locked && (
                <button
                  type="button"
                  onClick={() => {
                    setText(s.text);
                    setEditing(true);
                  }}
                  className="no-print inline-flex min-h-target items-center gap-1 px-2 text-sm font-semibold text-primary underline"
                >
                  <Icon name="pencil" className="h-4 w-4" /> Edit this step
                </button>
              )}
            </div>
          </>
        )}
      </Card>
    </li>
  );
}

function Check({ result }: { result: CheckResult | null }) {
  return (
    <Card aria-labelledby="design-check" className="rh-rise">
      <h2 id="design-check" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
        Lesson design check
      </h2>
      <p className="text-sm text-info">Teacher Growth Rubric, Domain I</p>
      {!result ? (
        <p role="status" className="mt-3 text-sm text-muted">
          Checking the plan…
        </p>
      ) : (
        <>
          <ul className="mt-3 flex flex-col gap-3">
            {result.items.map((i) => (
              <li key={i.id} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${i.status === "pass" ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}
                >
                  <Icon name={i.status === "pass" ? "check" : "warn"} className="h-4 w-4" />
                </span>
                <span>
                  <span className="block font-medium">
                    {i.label}{" "}
                    <span className="sr-only">
                      :{" "}
                      {i.status === "pass"
                        ? "done"
                        : i.status === "warning"
                          ? "could be stronger"
                          : "missing"}
                    </span>
                  </span>
                  {i.status !== "pass" && <span className="block text-sm text-info">{i.fix}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">{result.note}</p>
        </>
      )}
    </Card>
  );
}

/** "Sections in your template": jump to a step; an empty one is named, not only coloured. */
function SectionsJump({ steps }: { steps: PlanSection[] }) {
  function jump(id: string) {
    const el = document.getElementById(`step-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "start" }); // instant: no motion to switch off
    el.focus({ preventScroll: true });
  }
  const empty = steps.filter((s) => s.type !== "manual" && !s.text.trim()).length;
  return (
    <Card aria-labelledby="jump-h" className="rh-rise no-print">
      <h2 id="jump-h" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
        Sections in your template
      </h2>
      <p className="mt-1 text-sm text-muted">
        All {steps.length} are kept in your order.{" "}
        {empty > 0
          ? `${empty} ${empty === 1 ? "is" : "are"} empty. Choose one to jump to it.`
          : "Choose one to jump to it."}
      </p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {steps.map((s) => {
          const manual = s.type === "manual" && !s.text.trim();
          const none = !manual && !s.text.trim();
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => jump(s.id)}
                className={`inline-flex min-h-target items-center gap-1 rounded-full px-3 text-sm font-semibold ${none ? "bg-warn-bg text-warn" : "bg-tint-2 text-ink-soft hover:bg-tint"}`}
              >
                {none && <Icon name="warn" className="h-4 w-4" />}
                {s.heading}
                {none && <span className="font-normal"> (empty)</span>}
                {manual && <span className="font-normal"> (teacher completes)</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export default function Plan({ id }: { id: number }) {
  const { data, error, loading, retry } = useAsync(() => getPlan(id), `plan${id}`);
  const [local, setPlan] = useState<LessonPlan | null>(null);
  const plan = local ?? data;
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [groupName, setGroupName] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Pick<LessonTemplate, "id" | "name">[]>([]);
  const [customTemplates, setCustomTemplates] = useState<Pick<LessonTemplate, "id" | "name">[]>([]);
  const [tab, setTab] = useState("whole");
  const [msg, setMsg] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);

  useEffect(() => {
    listTemplates().then(setTemplates, () => undefined);
    listSchoolTemplates().then(
      (items) => setCustomTemplates(items.map((t) => ({ id: `teacher:${t.id}`, name: t.name }))),
      () => undefined,
    );
  }, []);
  useEffect(() => {
    if (!plan) return;
    checkPlan(plan.id).then(setCheck, () => setCheck(null));
  }, [plan]);
  useEffect(() => {
    if (plan?.group_id)
      getGroup(plan.group_id).then(
        (g) => setGroupName(g.name),
        () => setGroupName(null),
      );
  }, [plan?.group_id]);

  if (loading)
    return (
      <p role="status" className="p-4">
        Loading the lesson plan…
      </p>
    );
  if (error || !plan)
    return (
      <>
        <TopBar>
          <BackLink to="/plans">Lesson plans</BackLink>
        </TopBar>
        <ErrorMessage onRetry={retry}>{error ?? "We couldn't find that lesson plan."}</ErrorMessage>
      </>
    );

  const steps = plan.sections.filter((s) => s.kind === "suggestion");
  const templateOptions = [...templates, ...customTemplates];
  if (!templateOptions.some((t) => t.id === plan.template_id)) {
    templateOptions.push({ id: plan.template_id, name: plan.template_name });
  }
  const researchFor = (sid: string) =>
    plan.sections.filter((s) => s.kind === "research" && s.section_id === sid);
  const lead = plan.sections.filter((s) => s.kind === "research" && s.section_id === null);
  const objective = steps.find((s) => s.id === "objective")?.text.split("\n")[0];
  const adapt = plan.adaptations.find((a) => a.profile === tab);
  const std = plan.standard_code ? `, ${plan.standard_code}` : "";

  async function saveStep(sid: string, text: string): Promise<string | null> {
    try {
      setPlan(await updatePlan(plan!.id, { sections: { [sid]: text } }));
      return null;
    } catch (e) {
      return apiMessage(e);
    }
  }
  async function keep() {
    setFail(null);
    try {
      const p = await updatePlan(plan!.id, { saved: true });
      setPlan(p);
      groupsChanged();
      setMsg(p.group_id ? `Saved to ${groupName ?? "your class"}.` : "Saved.");
    } catch (e) {
      setFail(apiMessage(e));
    }
  }
  async function word() {
    setFail(null);
    try {
      await exportPlanDocx(plan!.id);
      setMsg("Your Word file is ready.");
    } catch (e) {
      setFail(apiMessage(e));
    }
  }
  async function switchTemplate(tid: string) {
    if (tid === plan!.template_id) return;
    setFail(null);
    setMsg("Building a new plan with that template…");
    try {
      const p = await draftLessonPlan({
        template_id: tid,
        grade: plan!.grade,
        skill: plan!.skill,
        standard_code: plan!.standard_code ?? undefined,
        minutes: plan!.minutes,
        profiles: plan!.profiles,
        group_id: plan!.group_id,
      });
      navigate(`/plans/${p.id}`);
    } catch (e) {
      setMsg(null);
      setFail(apiMessage(e));
    }
  }

  return (
    <SourcesScope sources={plan.sources} example={!!plan.example}>
      <TopBar>
        <BackLink to={plan.group_id ? `/classes/${plan.group_id}` : "/plans"}>
          {groupName ?? "Lesson plans"}
        </BackLink>
      </TopBar>
      <PageHero
        eyebrow={`Lesson plan, ${gradeLabel(plan.grade).toLowerCase()}, ${plan.minutes} minutes${std}`}
        title={plan.title}
        actions={
          <>
            <Button icon="print" onClick={() => window.print()}>
              Print
            </Button>
            <Button variant="primary" icon="word" onClick={word}>
              Save to Word
            </Button>
            {!plan.saved && (
              <Button variant="butter" icon="check" onClick={keep}>
                Save plan
              </Button>
            )}
          </>
        }
      >
        {plan.template_title && <p className="font-semibold">{plan.template_title}</p>}
        {objective && <p className="max-w-2xl">{objective}</p>}
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span data-testid="evidence-label">
            Evidence: <strong>{plan.evidence_label}</strong>
            {plan.mixed ? " (the research is mixed)" : ""}
          </span>
          {plan.example && <ExampleChip />}
        </p>
      </PageHero>
      <p role="status" className="sr-only">
        {msg}
      </p>
      {msg && (
        <p className="no-print rounded-row bg-ok-bg px-4 py-2 font-semibold text-ok">{msg}</p>
      )}
      {fail && <ErrorMessage>{fail}</ErrorMessage>}

      <p className="rh-card flex flex-wrap items-center gap-2 rounded-row bg-surface px-4 py-3 text-[15px]">
        <Icon name="spark" className="h-4 w-4 text-primary" />
        <span>
          <strong>Built from {groupName ?? "your choices"}.</strong> {plan.built_from}
        </span>
      </p>

      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex flex-col gap-[14px]">
          {plan.adaptations.length > 0 && (
            <div
              role="tablist"
              aria-label="Version"
              className="flex flex-wrap gap-1 self-start rounded-row bg-tint-2 p-1"
            >
              {[
                { key: "whole", label: "Whole group" },
                ...plan.adaptations.map((a) => ({ key: a.profile, label: a.label })),
              ].map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  type="button"
                  id={`ver-${t.key}`}
                  aria-selected={tab === t.key}
                  aria-controls="ver-panel"
                  tabIndex={tab === t.key ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  onKeyDown={(e) => {
                    const keys = ["whole", ...plan.adaptations.map((a) => a.profile)];
                    const i = keys.indexOf(t.key);
                    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
                    if (to >= 0) {
                      const k = keys[(to + keys.length) % keys.length];
                      setTab(k);
                      requestAnimationFrame(() => document.getElementById(`ver-${k}`)?.focus());
                    }
                  }}
                  className={`min-h-target rounded-row px-4 text-sm font-semibold ${tab === t.key ? "bg-surface text-ink shadow-card" : "text-ink-soft hover:bg-tint"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <div
            role="tabpanel"
            id="ver-panel"
            aria-labelledby={`ver-${tab}`}
            className="flex flex-col gap-[14px]"
          >
            {adapt ? (
              <Card aria-labelledby="adapt-h" className="rh-rise">
                <h2 id="adapt-h" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
                  {adapt.label}
                </h2>
                <p className="mt-1 text-sm text-muted">{adapt.note}</p>
                <ul className="mt-3 flex flex-col gap-3">
                  {adapt.changes.map((c) => (
                    <li key={c.text} className="flex flex-wrap items-start gap-2">
                      <Badge tone={c.type === "modification" ? "warn" : "info"}>
                        {c.type === "modification" ? "Modification" : "Accommodation"}
                      </Badge>
                      <span className="min-w-0 flex-1">
                        {c.text}
                        {c.note && (
                          <span className="mt-1 block text-sm font-semibold text-warn">
                            {c.note}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : (
              <>
                {lead.length > 0 && (
                  <Card aria-labelledby="lead-h" className="rh-rise">
                    <h2 id="lead-h" className="font-heading text-lg font-bold">
                      Research behind this lesson
                    </h2>
                    {lead.map((r) => (
                      <p key={r.id} className="mt-2 flex flex-wrap items-center gap-x-2">
                        <Badge tone="ink">Research says</Badge> <span>{r.text}</span>{" "}
                        <Citations ns={r.citations} />
                      </p>
                    ))}
                  </Card>
                )}
                <ol className="flex flex-col gap-3">
                  {steps.map((s, i) => (
                    <StepCard
                      key={s.id}
                      n={i + 1}
                      s={s}
                      research={researchFor(s.id)}
                      onSave={saveStep}
                      locked={false}
                    />
                  ))}
                </ol>
              </>
            )}
          </div>
          <p className="px-1 text-sm text-muted">
            Steps marked “Idea for your class” are ideas, not research findings.
          </p>
        </div>

        <div className="flex flex-col gap-[14px]">
          <Check result={check} />
          {!adapt && <SectionsJump steps={steps} />}
          <Card aria-labelledby="tpl-h" className="rh-rise">
            <h2 id="tpl-h" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
              Template
            </h2>
            <label htmlFor="tpl" className="mt-2 block text-sm font-semibold">
              Change the template
            </label>
            <select
              id="tpl"
              value={plan.template_id}
              onChange={(e) => switchTemplate(e.target.value)}
              className="mt-1 min-h-target w-full rounded-row bg-surface px-3 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
            >
              {templateOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p className="mt-2 text-sm text-muted">
              This builds a new plan. Your saved plans stay as they are.
            </p>
          </Card>
          <SourceList />
        </div>
      </div>
    </SourcesScope>
  );
}
