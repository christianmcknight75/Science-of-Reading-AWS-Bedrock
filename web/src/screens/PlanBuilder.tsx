import { useEffect, useRef, useState } from "react";
import {
  draftLessonPlan,
  listGroups,
  listSchoolTemplates,
  listTemplates,
  type Grade,
  type Group,
  type LessonTemplate,
  type Profile,
  type SchoolTemplate,
} from "../api";
import { navigate, useLocation } from "../app/router";
import { TopBar } from "../app/Shell";
import { Field, inputClass } from "../components/Field";
import { Mascot } from "../components/Mascot";
import { PageHero } from "../components/PageHero";
import { BackLink, Button, Card, ErrorMessage, ToggleChip } from "../components/ui";
import { apiMessage } from "../lib/apiMessage";
import { gradeLabel, useTopics } from "../lib/useTopics";

const PROFILES: { value: Profile; label: string }[] = [
  { value: "whole_class", label: "Whole class" },
  { value: "tier2", label: "Tier 2 group" },
  { value: "tier3", label: "Tier 3 group" },
  { value: "iep", label: "Students with IEPs" },
  { value: "english_learners", label: "English learners" },
  { value: "advanced", label: "Advanced readers" },
];
const GRADES: Grade[] = ["K", "1", "2", "3"];
const MINUTES = [15, 20, 30, 45, 60];
const DRAFT_PROGRESS: Record<string, string> = {
  retrieval: "Looking through the approved research…",
  generation: "Writing the lesson steps…",
  verification: "Checking the research claims and citations…",
  assembly: "Putting the lesson into your template…",
  persistence: "Finishing your draft…",
};

/** Build a lesson plan: pick a template, a grade (or a group), a skill, and who it is for. */
export default function PlanBuilder() {
  const { query } = useLocation();
  const [templates, setTemplates] = useState<LessonTemplate[]>([]);
  const [uploaded, setUploaded] = useState<SchoolTemplate[]>([]);
  const [uploadListError, setUploadListError] = useState(false);
  const [progress, setProgress] = useState(DRAFT_PROGRESS.retrieval);
  const draftRequest = useRef<AbortController | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [templateId, setTemplateId] = useState(query.get("template") ?? "gradual_release");
  const [groupId, setGroupId] = useState<number | null>(
    query.get("group") ? Number(query.get("group")) : null,
  );
  const [grade, setGrade] = useState<Grade>("2");
  const [skill, setSkill] = useState(query.get("skill") ?? "");
  const [standard, setStandard] = useState("");
  const [minutes, setMinutes] = useState(20);
  const [materials, setMaterials] = useState("");
  const [profiles, setProfiles] = useState<Profile[]>(["whole_class"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null); // a message from the server
  const [fieldError, setFieldError] = useState<string | null>(null); // "pick a skill"
  const { byGrade } = useTopics();

  useEffect(() => {
    listTemplates().then(setTemplates, () => setError("We could not load the lesson templates."));
    listSchoolTemplates().then(setUploaded, () => setUploadListError(true));
    listGroups()
      .then(setGroups, () => setGroups([]))
      .finally(() => setGroupsLoaded(true));
    return () => draftRequest.current?.abort();
  }, []);
  const group = groups.find((g) => g.id === groupId) ?? null;
  const g: Grade = group?.grade ?? grade;
  const tpl = templates.find((t) => t.id === templateId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldError(null);
    if (!group && !skill.trim()) {
      setFieldError("Pick a skill or topic for this lesson.");
      document.getElementById("plan-skill")?.focus();
      return;
    }
    if (draftRequest.current) return;
    if (!tpl && !uploaded.some((t) => `teacher:${t.id}` === templateId)) {
      setError("Choose an available lesson template.");
      return;
    }
    const controller = new AbortController();
    draftRequest.current = controller;
    setProgress(DRAFT_PROGRESS.retrieval);
    setBusy(true);
    try {
      const plan = await draftLessonPlan(
        {
          template_id: templateId,
          grade: group ? undefined : grade,
          skill: skill.trim() || undefined,
          standard_code: standard.trim() || undefined,
          minutes,
          materials: materials
            .split(",")
            .map((m) => m.trim())
            .filter(Boolean),
          profiles,
          group_id: group?.id ?? null,
        },
        (stage) => {
          if (DRAFT_PROGRESS[stage]) setProgress(DRAFT_PROGRESS[stage]);
        },
        controller.signal,
      );
      if (!controller.signal.aborted) navigate(`/plans/${plan.id}`);
    } catch (err) {
      if (!controller.signal.aborted) setError(apiMessage(err));
    } finally {
      draftRequest.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const toggle = (p: Profile) =>
    setProfiles((cur) =>
      cur.includes(p) ? (cur.length > 1 ? cur.filter((x) => x !== p) : cur) : [...cur, p],
    );

  return (
    <>
      <TopBar>
        <BackLink to={group ? `/classes/${group.id}` : "/plans"}>
          {group ? group.name : "Lesson plans"}
        </BackLink>
      </TopBar>
      <PageHero
        title="Plan a lesson"
        aside={<Mascot size={150} state={busy ? "thinking" : "idle"} />}
      >
        <p className="max-w-xl md:pr-40">
          Tell me the skill and who it’s for. I’ll build steps from approved research and mark which
          parts are research and which are my suggestions.
        </p>
      </PageHero>
      <Card className="rh-rise">
        <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
          <div className="grid gap-5 md:grid-cols-2">
            <Field id="plan-template" label="Template" hint={tpl?.description}>
              <select
                id="plan-template"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className={inputClass()}
              >
                {!tpl && !uploaded.some((t) => `teacher:${t.id}` === templateId) && (
                  <option value={templateId} disabled>
                    Choose a template
                  </option>
                )}
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                {uploaded.length > 0 && (
                  <optgroup label="Your uploaded templates">
                    {uploaded.map((t) => (
                      <option key={t.id} value={`teacher:${t.id}`}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {uploadListError && <p role="status">We could not load your uploaded templates.</p>}
            </Field>
            <Field
              id="plan-group"
              label="For which class?"
              hint="The grade, taught skills and what worked come from the class."
            >
              <select
                id="plan-group"
                value={groupId ?? ""}
                onChange={(e) => setGroupId(e.target.value ? Number(e.target.value) : null)}
                className={inputClass()}
              >
                <option value="">No class (choose a grade)</option>
                {groups.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}, {gradeLabel(x.grade).toLowerCase()}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {!group && (
            <fieldset>
              <legend className="mb-2 font-semibold">Grade</legend>
              <div className="flex flex-wrap gap-2">
                {GRADES.map((x) => (
                  <ToggleChip key={x} pressed={grade === x} onClick={() => setGrade(x)}>
                    {gradeLabel(x)}
                  </ToggleChip>
                ))}
              </div>
            </fieldset>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            <Field
              id="plan-skill"
              label="Skill or topic"
              hint={
                group
                  ? "Leave it empty to use this class’s next topic."
                  : "Such as vowel teams ai and ay."
              }
              error={fieldError ?? undefined}
            >
              <input
                id="plan-skill"
                list="plan-skill-list"
                value={skill}
                onChange={(e) => setSkill(e.target.value)}
                maxLength={80}
                autoComplete="off"
                className={inputClass()}
              />
              <datalist id="plan-skill-list">
                {(byGrade?.[g] ?? []).map((t) => (
                  <option key={t.id} value={t.name.split(" (")[0]} />
                ))}
              </datalist>
            </Field>
            <Field
              id="plan-standard"
              label="Standard code (optional)"
              hint="Free text for now, such as RF.2.3. Don’t type a student’s name."
            >
              <input
                id="plan-standard"
                value={standard}
                onChange={(e) => setStandard(e.target.value)}
                maxLength={30}
                autoComplete="off"
                className={inputClass()}
              />
            </Field>
            <Field id="plan-minutes" label="How long?">
              <select
                id="plan-minutes"
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
                className={inputClass()}
              >
                {MINUTES.map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id="plan-materials"
              label="Materials you have (optional)"
              hint="Separate with commas: word cards, projector."
            >
              <input
                id="plan-materials"
                value={materials}
                onChange={(e) => setMaterials(e.target.value)}
                className={inputClass()}
                autoComplete="off"
              />
            </Field>
          </div>
          <fieldset>
            <legend className="font-semibold">Who is it for?</legend>
            <p className="mb-2 text-sm text-muted">
              Pick every group in your class. Each one gets its own list of changes. Same
              grade-level standard, adapted instruction.
            </p>
            <div className="flex flex-wrap gap-2">
              {PROFILES.map((p) => (
                <ToggleChip
                  key={p.value}
                  pressed={profiles.includes(p.value)}
                  onClick={() => toggle(p.value)}
                >
                  {p.label}
                </ToggleChip>
              ))}
            </div>
          </fieldset>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <div className="flex items-center justify-end gap-3 border-t border-line pt-5">
            {busy && (
              <p role="status" className="text-sm text-muted">
                {progress}
              </p>
            )}
            <Button type="submit" variant="primary" icon="spark" disabled={busy || !groupsLoaded}>
              Build this lesson
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}
