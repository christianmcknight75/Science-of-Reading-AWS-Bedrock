import { useState, type FormEvent } from "react";
import { clearShowcaseSession, showcaseAuth } from "../../api/showcase";
import { Link, PageTitle } from "../../app/router";
import { TextInput } from "../../components/Field";
import { Button, Card } from "../../components/ui";
import { AuthLayout } from "./AuthLayout";

export default function ShowcaseAccount({ recovery = false }: { recovery?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"start" | "verify" | "done">("start");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!showcaseAuth || busy) return;
    setMessage("");
    setBusy(true);
    try {
      if (step === "start") {
        const address = email.trim();
        if (recovery) {
          await showcaseAuth.resetPasswordForEmail(address);
        } else {
          // Present the same result for new, existing and undisclosed addresses.
          await showcaseAuth.signUp({ email: address, password });
          setPassword("");
        }
        setStep("verify");
      } else {
        const { error } = await showcaseAuth.verifyOtp({
          email: email.trim(),
          token: code.trim(),
          type: recovery ? "recovery" : "email",
        });
        if (error) throw error;
        try {
          if (recovery) {
            const update = await showcaseAuth.updateUser({ password });
            if (update.error) throw update.error;
          }
          setStep("done");
        } finally {
          await clearShowcaseSession(recovery ? "global" : "local");
        }
      }
    } catch {
      setMessage(
        step === "start"
          ? "We could not request a code. Please try again later."
          : "We could not finish. Check the code or start again with a new code.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={
        <PageTitle className="">{recovery ? "Reset your password" : "Create an account"}</PageTitle>
      }
      intro={<p>Use this showcase with fictional classroom examples. Leave student details out.</p>}
    >
      <Card>
        {step === "done" ? (
          <p role="status">{recovery ? "Your password was updated." : "Your email is verified."}</p>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {message && <p role="alert">{message}</p>}
            {step === "verify" && (
              <p role="status">If this address can receive a code, check your email for it.</p>
            )}
            <TextInput
              id="showcase-email"
              label="Email address"
              type="email"
              value={email}
              autoComplete="email"
              readOnly={step === "verify"}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            {step === "verify" && (
              <TextInput
                id="showcase-code"
                label="Verification code"
                value={code}
                autoComplete="one-time-code"
                inputMode="numeric"
                onChange={(event) => setCode(event.target.value)}
                required
              />
            )}
            {((!recovery && step === "start") || (recovery && step === "verify")) && (
              <TextInput
                id="showcase-password"
                label="New password (at least 12 characters)"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={72}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            )}
            <Button type="submit" variant="primary" disabled={busy}>
              {step === "start"
                ? "Send verification code"
                : recovery
                  ? "Update password"
                  : "Verify email"}
            </Button>
            {step === "verify" && (
              <Button
                variant="quiet"
                disabled={busy}
                onClick={() => {
                  setCode("");
                  setMessage("");
                  setStep("start");
                }}
              >
                Start again
              </Button>
            )}
          </form>
        )}
        <Link to="/signin" className="mt-4 inline-flex min-h-target items-center underline">
          Back to sign in
        </Link>
      </Card>
    </AuthLayout>
  );
}
