import { useRef, useState } from "react";
import {
  deleteSchoolTemplate,
  listSchoolTemplates,
  uploadSchoolTemplate,
  type SchoolTemplate as T,
} from "../api";
import { apiMessage } from "../lib/apiMessage";
import { useAsync } from "../lib/useAsync";
import { Icon } from "./Icon";
import { Button, Card, ErrorMessage } from "./ui";

/** "Start from your school's template": upload your own .docx. We keep its headings (the structure). */
export function SchoolTemplate({ onChange }: { onChange?: (t: T | null) => void }) {
  const [version, setVersion] = useState(0);
  const { data, error, retry } = useAsync(listSchoolTemplates, `tpl${version}`);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const mine = data?.[0] ?? null;
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      const t = await uploadSchoolTemplate(file);
      onChange?.(t);
      setVersion((v) => v + 1);
    } catch (e) {
      setProblem(apiMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <Card aria-labelledby="school-h" className="rh-rise">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="school-h" className="font-heading text-lg font-bold">
            Start from your school’s template{" "}
            <span className="text-sm font-normal text-muted">
              Word templates keep their layout when possible. PDFs provide section headings for a
              Word export.
            </span>
          </h2>
        </div>
      </div>
      {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {mine ? (
          <span className="inline-flex min-h-target items-center gap-3 rounded-row bg-tint px-4">
            <Icon name="doc" className="h-5 w-5 text-primary" />
            <span>
              <span className="block font-semibold">{mine.name}</span>
              <span className="block text-xs text-muted">
                {mine.sections_found} sections found
                {mine.file_stored ? "" : ", original file not kept"}
              </span>
            </span>
          </span>
        ) : (
          <p className="text-muted">
            No template yet. Upload a Word or PDF template and I will read its sections.
          </p>
        )}
        <input
          ref={input}
          id="school-file"
          type="file"
          accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          hidden
          tabIndex={-1}
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <Button icon="plus" onClick={() => input.current?.click()} disabled={busy}>
          {mine ? "Upload a different one" : "Upload your template"}
        </Button>
        {mine && (
          <Button
            variant="quiet"
            onClick={async () => {
              await deleteSchoolTemplate(mine.id);
              onChange?.(null);
              setVersion((v) => v + 1);
            }}
          >
            Remove
          </Button>
        )}
      </div>
      {busy && (
        <p role="status" className="mt-2 text-sm text-muted">
          Reading your template…
        </p>
      )}
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
      {mine && (
        <details className="mt-3">
          <summary className="inline-flex min-h-target cursor-pointer items-center font-semibold text-primary underline">
            See the {mine.sections_found} sections
          </summary>
          <ol className="mt-2 flex flex-wrap gap-1.5">
            {mine.sections.map((s) => (
              <li
                key={s.id}
                className="rounded-full bg-tint-2 px-3 py-1 text-sm font-semibold text-ink-soft"
              >
                {s.heading}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-sm text-muted">{mine.note}</p>
        </details>
      )}
      <p className="mt-3 text-xs text-muted">
        Please make sure the file has no student names. A file with a name in it is read for its
        sections only and is not kept.
      </p>
    </Card>
  );
}
