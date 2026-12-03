import { PageTitle } from "../app/router";
import { useSettings, type Settings } from "../app/settings";
import { Badge, Card } from "../components/ui";
import { RadioChips } from "../components/RadioChips";
import { ReadAloud } from "../components/ReadAloud";
import { useState } from "react";
import { updateMyProfile } from "../api";
import { useAuth } from "../app/auth";
import { VOICES } from "../app/speech";
import { SHOWCASE } from "../api/showcase";
import { Button } from "../components/ui";

function Switch({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="relative flex min-h-target cursor-pointer items-center justify-between gap-4 rounded-lg border border-control bg-surface px-4 py-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary"
    >
      <span className="font-semibold">{label}</span>
      {/* The real checkbox covers the whole row, so the tap target is the full 48px row. */}
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
      <span
        aria-hidden="true"
        className={`flex items-center gap-2 rounded-full border-2 border-primary px-3 py-1 font-bold ${checked ? "bg-primary text-white" : "bg-surface text-ink"}`}
      >
        {checked ? "On" : "Off"}
      </span>
    </label>
  );
}

function ProfileCard() {
  const { user, adopt } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [district, setDistrict] = useState(user?.district ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!user || user.role !== "admin") return null;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !district.trim()) {
      setMsg({ ok: false, text: "Enter your name and your district." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      adopt(await updateMyProfile({ name: name.trim(), district: district.trim() }));
      setMsg({ ok: true, text: "Saved." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }
  const field =
    "mt-1 min-h-target w-full rounded-lg border border-control bg-surface px-3 text-ink";
  return (
    <Card aria-labelledby="profile">
      <h2 id="profile" className="mb-3 font-heading text-xl font-semibold">
        Your name and district
      </h2>
      <form onSubmit={save} className="flex flex-col gap-3" noValidate>
        <label className="font-semibold">
          Name
          <input
            className={field}
            value={name}
            maxLength={120}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="font-semibold">
          District
          <input
            className={field}
            value={district}
            maxLength={120}
            onChange={(e) => setDistrict(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
          <span role="status" className={msg?.ok ? "text-info" : "text-danger"}>
            {msg?.text}
          </span>
        </div>
      </form>
    </Card>
  );
}

export default function SettingsScreen() {
  const { settings: s, set } = useSettings();
  const preview =
    "Putting sounds together. Kids hear sounds one at a time and say them fast to make a word. Start with 2 sounds, then 3.";
  return (
    <>
      <PageTitle title="Text size and read aloud">Text size and read aloud</PageTitle>
      <p className="mt-2 text-lg text-muted">
        Change how things look and sound. It applies to every screen, and you can change it any
        time.
      </p>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <ProfileCard />
          <Card aria-labelledby="look">
            <h2 id="look" className="mb-3 font-heading text-xl font-semibold">
              How it looks
            </h2>
            <div className="flex flex-col gap-4">
              <RadioChips<Settings["textSize"]>
                legend="Text size"
                name="size"
                value={s.textSize}
                onChange={(v) => set("textSize", v)}
                options={[
                  { value: "normal", label: "Normal" },
                  { value: "large", label: "Large" },
                  { value: "xl", label: "Extra large" },
                ]}
              />
              <RadioChips<Settings["contrast"]>
                legend="Colors"
                name="contrast"
                value={s.contrast}
                onChange={(v) => set("contrast", v)}
                options={[
                  { value: "standard", label: "Standard" },
                  { value: "high", label: "High contrast" },
                ]}
              />
              <RadioChips<Settings["language"]>
                legend="Language"
                name="lang"
                value={s.language}
                onChange={(v) => set("language", v)}
                options={[
                  { value: "en", label: "English" },
                  { value: "es", label: "Español" },
                ]}
              />
              {s.language === "es" && (
                <p role="status" className="rounded-lg bg-notice-bg p-3 text-notice-text">
                  Spanish is coming later. For now everything is shown in English.
                </p>
              )}
              <RadioChips<"plain" | "both">
                legend="Words"
                name="words"
                value={s.trainingWords ? "both" : "plain"}
                onChange={(v) => set("trainingWords", v === "both")}
                options={[
                  { value: "plain", label: "Plain words only" },
                  { value: "both", label: "Also show training words" },
                ]}
              />
            </div>
          </Card>
          <Card aria-labelledby="sound">
            <h2 id="sound" className="mb-3 font-heading text-xl font-semibold">
              How it sounds and moves
            </h2>
            <div className="flex flex-col gap-3">
              <Switch
                id="ra"
                label="Read answers aloud for me"
                checked={s.readAloud}
                onChange={(v) => set("readAloud", v)}
              />
              <Switch
                id="sh"
                label="Show words with every sound"
                checked={s.soundHints}
                onChange={(v) => set("soundHints", v)}
              />
              <Switch
                id="rm"
                label="Less moving and animation"
                checked={s.reduceMotion}
                onChange={(v) => set("reduceMotion", v)}
              />
            </div>
            {SHOWCASE ? (
              <p className="mt-3 text-sm text-muted">
                Read-aloud uses an English voice installed on your device, when available.
              </p>
            ) : (
              <>
                <div className="mt-4">
                  <RadioChips<Settings["voice"]>
                    legend="Voice for “Listen to this answer”"
                    name="voice"
                    value={s.voice}
                    onChange={(v) => set("voice", v)}
                    options={VOICES.map((v) => ({
                      value: v.value,
                      label: `${v.label}, ${v.note}`,
                    }))}
                  />
                </div>
                <p className="mt-3 text-sm text-muted">
                  A natural voice reads whole answers. The answer text, never names, is sent to make
                  the audio. If the natural voice is not available, your device&apos;s own voice is
                  used.
                </p>
              </>
            )}
          </Card>
        </div>
        <Card aria-labelledby="prev" className="self-start">
          <h2 id="prev" className="mb-3 font-heading text-xl font-semibold">
            Preview
          </h2>
          <Badge>Research says</Badge>
          <p className="mt-3 text-lg">{preview}</p>
          <div className="mt-4">
            <ReadAloud text={preview} label="Read aloud" natural />
          </div>
        </Card>
      </div>
      <p className="mt-4 text-sm text-muted">
        Works with screen readers, keyboard only, and browser zoom.
      </p>
    </>
  );
}
