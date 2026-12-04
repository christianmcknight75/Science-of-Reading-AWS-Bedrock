import { useRef, useState, type FormEvent } from "react";
import {
  addTraining,
  browsePassages,
  deleteTraining,
  deleteTrainingFile,
  getLibrary,
  listSavedAnswers,
  listTrainings,
  uploadTrainingFiles,
  type LibrarySource,
  type PassagePage,
  type ProviderKind,
  type Training,
} from "../api";
import { Link, PageTitle } from "../app/router";
import { TopBar } from "../app/Shell";
import { EvidenceLabel } from "../components/EvidenceLabel";
import { Field, TextInput, describedBy, inputClass } from "../components/Field";
import { Icon } from "../components/Icon";
import { LibraryUpdated } from "../components/LibraryUpdated";
import { SourceTitle } from "../components/Sources";
import { Badge, Button, Card, ErrorMessage } from "../components/ui";
import { useAsync } from "../lib/useAsync";
import { apiMessage } from "../lib/apiMessage";

export type LearningTab = "saved" | "trainings" | "library";
const TABS: { id: LearningTab; label: string }[] = [
  { id: "saved", label: "Saved answers" },
  { id: "trainings", label: "Trainings I’ve done" },
  { id: "library", label: "Research library" },
];
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** The three tabs are three pages, so each can be linked to and the back button works. */
function Tabs({ current }: { current: LearningTab }) {
  return (
    <nav
      aria-label="My learning sections"
      className="rh-card inline-flex rounded-card bg-tint-2 p-1"
    >
      <ul className="flex flex-wrap gap-1">
        {TABS.map((t) => (
          <li key={t.id}>
            <Link
              to={`/learning/${t.id}`}
              aria-current={current === t.id ? "page" : undefined}
              className={`inline-flex min-h-target items-center rounded-row px-4 text-[15px] font-semibold ${
                current === t.id ? "bg-surface text-ink shadow-card" : "text-ink-soft hover:bg-tint"
              }`}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Saved() {
  const [grade, setGrade] = useState<string>("");
  const [topic, setTopic] = useState<string>("");
  const { data, error, loading, retry } = useAsync(
    () => listSavedAnswers({ grade: grade || undefined, topic: topic || undefined }),
    `${grade}|${topic}`,
  );
  const chip = (on: boolean) =>
    `min-h-target rounded-full px-4 text-sm font-semibold ${
      on
        ? "bg-ink text-white"
        : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)] hover:bg-tint"
    }`;
  return (
    <section aria-labelledby="saved-h" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="saved-h" className="font-heading text-2xl font-bold">
          {data
            ? `${data.count} saved ${data.count === 1 ? "answer" : "answers"}`
            : "Saved answers"}{" "}
          <span className="text-sm font-normal text-muted">Newest first</span>
        </h2>
        <div role="group" aria-label="Filter saved answers" className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!grade && !topic}
            className={chip(!grade && !topic)}
            onClick={() => (setGrade(""), setTopic(""))}
          >
            All
          </button>
          {(data?.grades ?? []).map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={grade === g}
              className={chip(grade === g)}
              onClick={() => setGrade(grade === g ? "" : g)}
            >
              {g === "K" ? "Kindergarten" : `Grade ${g}`}
            </button>
          ))}
          {(data?.topics ?? []).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={topic === t}
              className={chip(topic === t)}
              onClick={() => setTopic(topic === t ? "" : t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
      {loading && !error && (
        <p role="status" className="text-muted">
          Loading…
        </p>
      )}
      {data && data.items.length === 0 && (
        <p className="text-muted">
          Nothing saved yet. Use “Save” on an answer to keep it here.{" "}
          <Link to="/ask" className="font-semibold text-primary underline">
            Ask a question
          </Link>
        </p>
      )}
      <ul className="flex flex-col gap-[14px]">
        {data?.items.map((a) => (
          <li key={a.id}>
            <Card as="article" className="flex flex-col gap-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h3 className="font-heading text-lg font-bold">“{a.title}”</h3>
                <span className="text-sm text-muted">Saved {day(a.created_at)}</span>
              </div>
              {a.summary && <p>{a.summary}</p>}
              <div className="flex flex-wrap items-center gap-2">
                {a.evidence_label && <EvidenceLabel label={a.evidence_label} mixed={a.mixed} />}
                {a.grade && (
                  <Badge tone="plain">
                    {a.grade === "K" ? "Kindergarten" : `Grade ${a.grade}`}
                  </Badge>
                )}
                {a.topics.map((t) => (
                  <Badge key={t} tone="plain">
                    {t}
                  </Badge>
                ))}
                {a.myth_flagged && <Badge tone="warn">Myth flagged</Badge>}
              </div>
              <div>
                <Link
                  to={`/saved/${a.id}`}
                  className="inline-flex min-h-target items-center font-semibold text-primary underline"
                >
                  Open<span className="sr-only">: {a.title}</span>
                </Link>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PROVIDERS: [ProviderKind, string][] = [
  ["state", "State department of education"],
  ["district", "District"],
  ["school", "School"],
  ["online", "Online course"],
  ["other", "Other"],
];
const MAX_FILES = 5;
const MAX_FILE_MB = 10;
const FILE_HINT =
  "Slides, handouts or notes from the training (PDF, Word or .txt, up to 5 files, 10 MB each). " +
  "Please remove student names first. We keep the text, not the file.";
const FILE_INPUT =
  `${inputClass()} py-2 file:mr-3 file:min-h-[36px] file:cursor-pointer file:rounded-row ` +
  "file:border-0 file:bg-tint-2 file:px-3 file:font-semibold file:text-ink";

/** Checks the same limits as the server so the teacher hears about a problem straight away. */
function fileProblem(picked: File[], already: number): string | null {
  if (already + picked.length > MAX_FILES)
    return `You can add up to ${MAX_FILES} files to one training.`;
  for (const f of picked) {
    if (!/\.(pdf|docx|txt)$/i.test(f.name))
      return `${f.name}: please use a PDF, a Word (.docx) file or a .txt file.`;
    if (f.size > MAX_FILE_MB * 1_000_000) return `${f.name} is over ${MAX_FILE_MB} MB.`;
  }
  return null;
}

/** The files of one training: name, pages, date added, Remove; and a way to add more later. */
function TrainingFiles({ t, onChange }: { t: Training; onChange: () => void }) {
  const [picked, setPicked] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = `tf-${t.id}`;
  async function add() {
    const bad = fileProblem(picked, t.files.length);
    if (bad) return setProblem(bad);
    setBusy(true);
    setProblem(null);
    try {
      await uploadTrainingFiles(t.id, picked);
      setPicked([]);
      if (input.current) input.current.value = "";
      onChange();
    } catch (err) {
      setProblem(apiMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3 w-full border-t border-line pt-3">
      <h4 className="font-semibold">Training files</h4>
      {t.files.length === 0 ? (
        <p className="text-sm text-muted">No files added yet.</p>
      ) : (
        <ul className="mt-1 flex flex-col gap-1">
          {t.files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {f.file_name}{" "}
                <span className="text-sm text-muted">
                  · {f.pages} {f.pages === 1 ? "page" : "pages"} · added {day(f.added_at)}
                </span>
              </span>
              <Button
                variant="quiet"
                aria-label={`Remove ${f.file_name} from ${t.title}`}
                onClick={async () => {
                  if (
                    !window.confirm(
                      `Remove ${f.file_name}? Reading Helper will stop using it in your answers.`,
                    )
                  )
                    return;
                  try {
                    await deleteTrainingFile(t.id, f.id);
                    onChange();
                  } catch (err) {
                    setProblem(apiMessage(err));
                  }
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {t.files.length < MAX_FILES && (
        <div className="mt-2 flex flex-col gap-2">
          <Field id={id} label="Add training files" hint={FILE_HINT} error={problem ?? undefined}>
            <input
              ref={input}
              id={id}
              type="file"
              multiple
              accept=".pdf,.docx,.txt"
              aria-describedby={describedBy(id, FILE_HINT, problem ?? undefined)}
              className={FILE_INPUT}
              onChange={(e) => setPicked(Array.from(e.target.files ?? []))}
            />
          </Field>
          <div>
            <Button onClick={add} disabled={busy || picked.length === 0}>
              {busy ? "Adding…" : "Upload files"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Trainings() {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<ProviderKind>("district");
  const [when, setWhen] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [addNote, setAddNote] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [filesProblem, setFilesProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const { data, error, loading, retry } = useAsync(listTrainings, `trainings${version}`);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setProblem(null);
    setFilesProblem(null);
    const bad = fileProblem(files, 0);
    if (bad) return setFilesProblem(bad);
    let made: Training;
    try {
      made = await addTraining({ title, provider_kind: kind, when_label: when });
    } catch (err) {
      return setProblem(apiMessage(err));
    }
    let note: string | null = null;
    if (files.length > 0) {
      try {
        await uploadTrainingFiles(made.id, files);
      } catch (err) {
        note = `Your training was added, but the files were not: ${apiMessage(err)} You can add them below.`;
      }
    }
    setTitle("");
    setWhen("");
    setFiles([]);
    setAdding(false);
    setAddNote(note);
    setVersion((v) => v + 1);
  }
  const items = data?.items ?? [];
  return (
    <section aria-labelledby="tr-h" className="flex flex-col gap-4">
      <h2 id="tr-h" className="font-heading text-2xl font-bold">
        Trainings I’ve done{" "}
        <span className="text-sm font-normal text-muted">
          Added by you, so answers can refer back to them
        </span>
      </h2>
      <p role="note" className="flex items-start gap-2 rounded-card bg-tint p-4 text-info">
        <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0" />
        {data?.note ??
          "This is your own list, for your own reference. It is not a record of PD credit and is never reported to anyone."}
      </p>
      {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
      {addNote && (
        <p role="status" className="rounded-card bg-notice-bg p-4 text-notice-text">
          {addNote}
        </p>
      )}
      {loading && !error && (
        <p role="status" className="text-muted">
          Loading…
        </p>
      )}
      <ul className="flex flex-col gap-[14px]">
        {items.map((t) => (
          <li key={t.id}>
            <Card as="article" className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-heading text-lg font-bold">{t.title}</h3>
                <p className="text-sm text-muted">
                  {t.provider_label}, {t.when_label}
                </p>
              </div>
              <Button
                variant="quiet"
                onClick={async () => {
                  await deleteTraining(t.id);
                  setVersion((v) => v + 1);
                }}
                aria-label={`Remove ${t.title}`}
              >
                Remove
              </Button>
              <TrainingFiles t={t} onChange={() => setVersion((v) => v + 1)} />
            </Card>
          </li>
        ))}
      </ul>
      {adding ? (
        <Card as="div">
          <form onSubmit={submit} className="flex flex-col gap-4">
            <h3 className="font-heading text-lg font-bold">Add a training</h3>
            <TextInput
              id="tr-title"
              label="Name of the training"
              value={title}
              maxLength={80}
              required
              onChange={(e) => setTitle(e.target.value)}
              hint="Please don’t type student or school names."
              error={problem ?? undefined}
            />
            <Field id="tr-kind" label="Who ran it">
              <select
                id="tr-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as ProviderKind)}
                className={inputClass()}
              >
                {PROVIDERS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <TextInput
              id="tr-when"
              label="When"
              value={when}
              required
              placeholder="Spring 2024"
              onChange={(e) => setWhen(e.target.value)}
            />
            <Field
              id="tr-files"
              label="Training files (optional)"
              hint={FILE_HINT}
              error={filesProblem ?? undefined}
            >
              <input
                id="tr-files"
                type="file"
                multiple
                accept=".pdf,.docx,.txt"
                aria-describedby={describedBy("tr-files", FILE_HINT, filesProblem ?? undefined)}
                className={FILE_INPUT}
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
            </Field>
            <div className="flex gap-3">
              <Button type="submit" variant="primary">
                Add training
              </Button>
              <Button onClick={() => setAdding(false)}>Cancel</Button>
            </div>
          </form>
        </Card>
      ) : (
        <div>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex min-h-target items-center gap-2 rounded-row border-2 border-dashed border-control px-4 font-semibold text-primary"
          >
            <Icon name="plus" className="h-4 w-4" />
            Add a training
          </button>
        </div>
      )}
      <p className="text-sm">
        Want a training topic as this week’s plan?{" "}
        <Link
          to="/training"
          className="inline-flex min-h-target items-center font-semibold text-primary underline"
        >
          Turn a training topic into a plan
        </Link>
      </p>
    </section>
  );
}

function Passages({ source }: { source: LibrarySource }) {
  const [pages, setPages] = useState<PassagePage[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function more() {
    setBusy(true);
    try {
      const offset = pages.reduce((n, p) => n + p.passages.length, 0);
      const next = await browsePassages(source.source_id, offset);
      setPages((p) => [...p, next]);
    } catch (e) {
      setProblem(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const shown = pages.flatMap((p) => p.passages);
  const total = pages[0]?.total ?? source.passages;
  return (
    <div className="mt-3 border-t border-line pt-3">
      {shown.length === 0 && (
        <Button onClick={more} disabled={busy} aria-label={`Browse passages from ${source.title}`}>
          Browse passages
        </Button>
      )}
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
      <ol className="flex flex-col gap-3">
        {shown.map((p) => (
          <li key={p.passage_id} className="rounded-row bg-bg p-3 text-sm">
            <p className="font-semibold text-muted">{p.section}</p>
            <p className="mt-1">{p.text}</p>
          </li>
        ))}
      </ol>
      {shown.length > 0 && shown.length < total && (
        <Button className="mt-3" onClick={more} disabled={busy}>
          Show more passages
        </Button>
      )}
    </div>
  );
}

function Library() {
  const { data, error, loading, retry } = useAsync(getLibrary, "library");
  return (
    <section aria-labelledby="lib-h" className="flex flex-col gap-4">
      <h2 id="lib-h" className="font-heading text-2xl font-bold">
        Research library{" "}
        <span className="text-sm font-normal text-muted">
          {data ? `The ${data.total} approved sources every answer is drawn from` : ""}
        </span>
      </h2>
      <p className="-mt-2 text-sm text-muted">
        <LibraryUpdated />
      </p>
      {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
      {loading && !error && (
        <p role="status" className="text-muted">
          Loading…
        </p>
      )}
      {data && (
        <>
          <Card as="div" className="flex flex-wrap items-center justify-between gap-3">
            <p>{data.note}</p>
            <span className="flex gap-2">
              <Badge tone="ok">{data.current} current</Badge>
              <Badge tone="warn">{data.foundational} foundational</Badge>
            </span>
          </Card>
          <ul className="flex flex-col gap-[14px]">
            {data.sources.map((s) => (
              <li key={s.source_id}>
                <Card as="article">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-heading text-lg font-bold">
                        <SourceTitle title={s.title} url={s.url} />
                      </h3>
                      <p className="text-sm text-muted">
                        {[
                          s.publisher,
                          s.source_type.replace(/_/g, " "),
                          `${s.passages.toLocaleString()} passages`,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                    <Badge tone={s.status === "current" ? "ok" : "warn"}>
                      {s.year ?? ""} {s.status}
                    </Badge>
                  </div>
                  <Passages source={s} />
                </Card>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">
            The Mississippi standards will be browsable here once the standards file is loaded.
          </p>
        </>
      )}
    </section>
  );
}

export default function Learning({ tab }: { tab: LearningTab }) {
  return (
    <>
      <TopBar>
        <PageTitle className="font-heading text-2xl font-bold leading-tight">My learning</PageTitle>
        <p className="text-sm text-muted">
          Everything you have kept, in one place. Nothing here is shared with your school or
          district.
        </p>
      </TopBar>
      <Tabs current={tab} />
      {tab === "saved" && <Saved />}
      {tab === "trainings" && <Trainings />}
      {tab === "library" && <Library />}
    </>
  );
}
