import { useRef, useState, type FormEvent } from "react";
import { ApiError, changePassword } from "../../api";
import { PageTitle } from "../../app/router";
import { useAuth } from "../../app/auth";
import { ErrorSummary, TextInput } from "../../components/Field";
import { Button, Card } from "../../components/ui";
import { AuthLayout } from "./AuthLayout";

/** Shown instead of the whole app while an administrator-set temporary password is still in use. */
export default function ChangePassword() {
  const { adopt, signOut } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ id: string; message: string }[]>([]);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const summary = useRef<HTMLDivElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: { id: string; message: string }[] = [];
    if (!current) errs.push({ id: "current", message: "Enter your temporary password" });
    if (next.length < 12)
      errs.push({ id: "next", message: "Choose a password with at least 12 characters" });
    else if (next === current)
      errs.push({
        id: "next",
        message: "Choose a password that is different from the temporary one",
      });
    if (again !== next) errs.push({ id: "again", message: "Type the same new password again" });
    setErrors(errs);
    setFail(null);
    if (errs.length) {
      queueMicrotask(() => summary.current?.focus());
      return;
    }
    setBusy(true);
    try {
      const r = await changePassword(current, next);
      adopt(r.user);
    } catch (ex) {
      setFail(ex instanceof ApiError ? ex.message : "That did not work. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const err = (id: string) => errors.find((x) => x.id === id)?.message;
  const type = show ? "text" : "password";

  return (
    <AuthLayout
      eyebrow="One more step"
      title={<PageTitle title="Choose a new password">Choose a new password</PageTitle>}
      intro={
        <p>
          You signed in with a temporary password. Choose your own now. You will not be asked again.
        </p>
      }
    >
      <Card aria-labelledby="change-form" className="rh-rise">
        <h2 id="change-form" className="sr-only">
          New password form
        </h2>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <ErrorSummary errors={errors} innerRef={summary} />
          {fail && (
            <p
              role="alert"
              className="rounded-xl border-2 border-idea bg-notice-bg p-3 font-semibold text-notice-text"
            >
              {fail}
            </p>
          )}
          <TextInput
            id="current"
            label="Temporary password"
            type={type}
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            error={err("current")}
          />
          <TextInput
            id="next"
            label="New password"
            hint="At least 12 characters. A few random words work well."
            type={type}
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            error={err("next")}
          />
          <TextInput
            id="again"
            label="New password, again"
            type={type}
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
            error={err("again")}
          />
          <Button
            variant="quiet"
            aria-pressed={show}
            onClick={() => setShow(!show)}
            className="!px-0"
          >
            {show ? "Hide passwords" : "Show passwords"}
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Saving…" : "Save new password"}
            </Button>
            <Button variant="quiet" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </form>
      </Card>
    </AuthLayout>
  );
}
