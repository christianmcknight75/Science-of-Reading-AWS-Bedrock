import { useRef, useState, type FormEvent } from "react";
import { ApiError, requestAccess } from "../../api";
import { Link, navigate, PageTitle } from "../../app/router";
import { ErrorSummary, Field, TextInput, describedBy, inputClass } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Mascot } from "../../components/Mascot";
import { Button, ToggleChip } from "../../components/ui";
import { DisplayControls } from "./AuthLayout";

const ROLES = [
  "Classroom teacher",
  "Reading coach or interventionist",
  "School leader",
  "District staff",
  "Other",
];
// Grades 4 and 5 stay hidden until research sources exist for them (docs/OPEN_QUESTIONS.md 35).
const GRADES = ["K", "1", "2", "3", "Other"];

export default function RequestAccess() {
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [district, setDistrict] = useState("");
  const [role, setRole] = useState("Classroom teacher");
  const [grades, setGrades] = useState<string[]>([]);
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<{ id: string; message: string }[]>([]);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const summary = useRef<HTMLDivElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: { id: string; message: string }[] = [];
    if (!first.trim()) errs.push({ id: "first", message: "Enter your first name" });
    if (!last.trim()) errs.push({ id: "last", message: "Enter your last name" });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      errs.push({ id: "email", message: "Enter a school email address, like name@school.org" });
    if (!district.trim()) errs.push({ id: "district", message: "Enter your district" });
    if (!agree) errs.push({ id: "agree", message: "Tick the box to say you understand" });
    setErrors(errs);
    setFail(null);
    if (errs.length) {
      queueMicrotask(() => summary.current?.focus());
      return;
    }
    setBusy(true);
    try {
      const g = grades.length ? `, grades ${grades.join(" ")}` : "";
      await requestAccess({
        name: `${first.trim()} ${last.trim()}`,
        email: email.trim(),
        district: district.trim(),
        job_role: `${role}${g}`.slice(0, 60),
      });
      navigate("/request-received");
    } catch (ex) {
      setFail(
        ex instanceof ApiError ? ex.message : "We could not send your request. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const err = (id: string) => errors.find((x) => x.id === id)?.message;
  const toggle = (g: string) =>
    setGrades((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]));

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-5 px-5 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/signin" className="flex min-h-target items-center gap-2.5 text-ink">
          <Mascot size={38} bob={false} testId="mascot-logo" />
          <span className="font-heading text-lg font-extrabold tracking-[-0.02em]">
            Reading Helper
          </span>
        </Link>
        <p className="text-sm">
          Already have an account?{" "}
          <Link
            to="/signin"
            className="inline-flex min-h-target items-center font-bold text-primary underline"
          >
            Sign in
          </Link>
        </p>
      </div>
      <DisplayControls />
      <PageTitle
        title="Request access"
        className="font-heading text-4xl font-extrabold tracking-[-0.03em]"
      >
        Request access
      </PageTitle>
      <p className="text-lg text-muted">
        Reading Helper is invite only during the pilot. Tell us where you teach and an administrator
        at your district will review it. You’ll get an email with a link to set your password.
      </p>
      <p
        role="note"
        className="flex items-center gap-2 rounded-card bg-tint p-3 font-semibold text-info"
      >
        <Icon name="info" className="h-5 w-5 shrink-0" />
        We never ask for student information, and none is ever stored.
      </p>
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <ErrorSummary errors={errors} innerRef={summary} />
        {fail && (
          <p
            role="alert"
            className="rounded-xl border-2 border-idea bg-notice-bg p-3 font-semibold text-notice-text"
          >
            {fail}
          </p>
        )}
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 font-heading text-lg font-bold">About you</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              id="first"
              label="First name"
              autoComplete="given-name"
              value={first}
              onChange={(e) => setFirst(e.target.value)}
              error={err("first")}
            />
            <TextInput
              id="last"
              label="Last name"
              autoComplete="family-name"
              value={last}
              onChange={(e) => setLast(e.target.value)}
              error={err("last")}
            />
          </div>
          <TextInput
            id="email"
            label="School email"
            hint="Use your district address. Personal addresses slow down approval."
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={err("email")}
          />
        </fieldset>
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 font-heading text-lg font-bold">Where you teach</legend>
          <TextInput
            id="district"
            label="District"
            autoComplete="organization"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            error={err("district")}
          />
          <Field id="role" label="Your role" error={err("role")}>
            <select
              id="role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              aria-describedby={describedBy("role", undefined, err("role"))}
              className={inputClass(err("role"))}
            >
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Field>
        </fieldset>
        <fieldset>
          <legend className="font-heading text-lg font-bold">Grades you teach</legend>
          <p className="mb-2 text-sm text-muted">
            Pick every one that applies. This decides which research and standards you see.
          </p>
          <div className="flex flex-wrap gap-2">
            {GRADES.map((g) => (
              <ToggleChip key={g} pressed={grades.includes(g)} onClick={() => toggle(g)}>
                {g}
              </ToggleChip>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="flex min-h-target cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              id="agree"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
              aria-describedby={err("agree") ? "agree-error" : undefined}
              aria-invalid={err("agree") ? true : undefined}
              className="mt-1 h-5 w-5 accent-[var(--color-primary)]"
            />
            <span>
              I understand Reading Helper gives advisory drafts for my review, and does not replace
              district guidance or my literacy coach.
            </span>
          </label>
          {err("agree") && (
            <p id="agree-error" className="font-semibold text-warn">
              <span className="mr-1 rounded bg-warn-bg px-1">Error:</span>
              {err("agree")}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Sending…" : "Send request"}
          </Button>
          <span className="text-sm text-muted">
            Most requests are reviewed within two school days.
          </span>
        </div>
      </form>
      <p className="border-t border-line pt-3 text-xs text-muted">
        Advisory only. Reading Helper never stores student names, scores or work, and does not
        evaluate teachers. Requests are reviewed by a district administrator.
      </p>
    </div>
  );
}
