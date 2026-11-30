import { useEffect, useRef, useState } from "react";
import { useHelper } from "../app/helper";
import { Icon } from "./Icon";

// Voice input ("Say it") is built but OFF behind VOICE_INPUT_ENABLED. While the flag is off the
// control is not rendered at all (hidden, not disabled). Which speech service MDE and the Hub will
// approve is an open question (docs/OPEN_QUESTIONS.md 36): the browser's recognition sends audio to
// the browser vendor, so it must not be switched on before that is answered.
interface Rec {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type RecCtor = new () => Rec;
const ctor = (): RecCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export function VoiceButton({
  onText,
  label = "Say it",
}: {
  onText: (text: string) => void;
  label?: string;
}) {
  const { voice, server } = useHelper();
  const [on, setOn] = useState(false);
  const rec = useRef<Rec | null>(null);
  useEffect(() => () => rec.current?.stop(), []);
  if (!voice || !server?.voice_input || !ctor()) return null;
  const toggle = () => {
    if (on) {
      rec.current?.stop();
      return;
    }
    const C = ctor();
    if (!C) return;
    const r = new C();
    r.lang = "en-US";
    r.interimResults = false;
    r.onresult = (e) =>
      onText(
        Array.from(e.results, (x) => x[0].transcript)
          .join(" ")
          .trim(),
      );
    r.onend = () => setOn(false);
    r.onerror = () => setOn(false);
    rec.current = r;
    setOn(true);
    r.start();
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      className="inline-flex min-h-target items-center gap-1.5 rounded-row bg-tint px-3 text-sm font-semibold text-info"
    >
      <Icon name="speaker" className="h-4 w-4" />
      {on ? "Stop" : label}
    </button>
  );
}
