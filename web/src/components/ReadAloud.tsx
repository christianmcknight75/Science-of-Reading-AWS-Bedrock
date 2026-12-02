import { useEffect } from "react";
import { useSettings } from "../app/settings";
import { SPEEDS, useListen, useSpeech } from "../app/speech";
import { Button } from "./ui";

/** Short lines ("Hear it"): the browser's best local voice, a button that starts and stops it. */
function QuickRead({ text, label }: { text: string; label: string }) {
  const { speak, stop, speaking, supported } = useSpeech();
  if (!supported) return null;
  return speaking ? (
    <Button onClick={stop} icon="stop" className="no-print">
      Stop reading
    </Button>
  ) : (
    <Button onClick={() => speak(text)} icon="speaker" className="no-print">
      {label}
    </Button>
  );
}

/** Whole answers: the natural voice with play/pause and speed; the browser voice if it is not available. */
function Listen({ text, label }: { text: string; label: string }) {
  const { settings, set } = useSettings();
  const { state, play, pause, resume, stop, usingBrowser } = useListen(text);
  useEffect(() => {
    if (settings.readAloud && text) void play();
    // only when the answer (or the switch) changes, not when the voice or speed does
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.readAloud, text]);
  const first = state === "idle" || state === "loading";
  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      {first ? (
        <Button onClick={() => void play()} icon="speaker" disabled={state === "loading"}>
          {state === "loading" ? "Getting the voice ready…" : label}
        </Button>
      ) : (
        <>
          <Button
            onClick={state === "playing" ? pause : resume}
            icon={state === "playing" ? "pause" : "play"}
          >
            {state === "playing" ? "Pause" : "Play"}
          </Button>
          <Button onClick={stop} icon="stop">
            Stop
          </Button>
        </>
      )}
      <div role="group" aria-label="Listening speed" className="flex items-center gap-1">
        {SPEEDS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={settings.speechRate === r}
            disabled={usingBrowser}
            onClick={() => set("speechRate", r)}
            className={`min-h-target min-w-target rounded-row px-3 font-semibold disabled:opacity-50 ${
              settings.speechRate === r
                ? "bg-tint text-info shadow-[inset_0_0_0_2px_var(--color-primary)]"
                : "bg-surface shadow-[inset_0_0_0_1px_var(--color-control-border)]"
            }`}
          >
            {r}x
          </button>
        ))}
      </div>
      <span role="status" className="sr-only">
        {state === "loading" ? "Getting the voice ready" : ""}
        {state === "playing" ? "Playing" : ""}
        {state === "paused" ? "Paused" : ""}
      </span>
    </div>
  );
}

/** Reads the given text aloud. Hidden when neither the natural voice nor a browser voice can be used. */
export function ReadAloud({
  text,
  label = "Read this answer aloud",
  natural = false,
}: {
  text: string;
  label?: string;
  /** whole answers use the natural voice; short lines use the browser's voice */
  natural?: boolean;
}) {
  if (natural) return <Listen text={text} label={label} />;
  return <QuickRead text={text} label={label} />;
}
