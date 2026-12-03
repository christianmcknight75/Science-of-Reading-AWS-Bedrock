import { useCallback, useEffect, useRef, useState } from "react";
import { getSpeech } from "../api";
import { SHOWCASE } from "../api/showcase";
import { useSettings } from "./settings";

// ---------------------------------------------------------------- the browser's own voice (fallback)
export const speechSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

const ROBOTIC =
  /^(fred|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox)$/i;
const NATURAL = /natural|neural|premium|enhanced|siri|google us english/i;
const PREFERRED = /^(ava|samantha|allison|evan|nicky|zoe|aria|jenny|michelle|ana|emma|serena)\b/i;

/** The best English voice this device has: enhanced or premium first, never the default robotic one. */
export function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter(
    (v) => (!SHOWCASE || v.localService) && /^en(?:[-_]|$)/i.test(v.lang),
  );
  const score = (v: SpeechSynthesisVoice) => {
    let n = 0;
    if (/^en[-_]US$/i.test(v.lang)) n += 4;
    if (/premium/i.test(v.name)) n += 12;
    if (/enhanced/i.test(v.name)) n += 10;
    if (/natural|neural/i.test(v.name)) n += 9;
    if (NATURAL.test(v.name)) n += 3;
    if (PREFERRED.test(v.name)) n += 3;
    if (!v.localService) n += 1;
    if (/compact/i.test(v.name) || ROBOTIC.test(v.name)) n -= 20;
    return n;
  };
  return [...english].sort((a, b) => score(b) - score(a))[0] ?? null;
}

const BROWSER_RATE = 0.95;

function useBrowserVoice() {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  useEffect(() => {
    if (!speechSupported()) return;
    const load = () => setVoice(pickVoice(window.speechSynthesis.getVoices()));
    load();
    window.speechSynthesis.addEventListener?.("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", load);
  }, []);
  return voice;
}

/** Short phrases and words (class board, "Hear it"): the browser's best local voice. */
export function useSpeech() {
  const [speaking, setSpeaking] = useState(false);
  const voice = useBrowserVoice();
  const stop = useCallback(() => {
    if (!speechSupported()) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);
  const speak = useCallback(
    (text: string) => {
      if (!speechSupported() || (SHOWCASE && !voice?.localService)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      if (voice) u.voice = voice;
      u.rate = BROWSER_RATE;
      u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(u);
    },
    [voice],
  );
  useEffect(() => stop, [stop]); // stop when the screen goes away
  return {
    speak,
    stop,
    speaking,
    supported: speechSupported() && (!SHOWCASE || Boolean(voice?.localService)),
  };
}

// ---------------------------------------------------------------- the natural voice (Polly)
export type ListenState = "idle" | "loading" | "playing" | "paused";
export const SPEEDS = [0.9, 1, 1.1] as const;
export const VOICES = [
  { value: "Ruth", label: "Ruth", note: "warm and calm" },
  { value: "Joanna", label: "Joanna", note: "clear and friendly" },
  { value: "Matthew", label: "Matthew", note: "steady and low" },
] as const;

const clips = new Map<string, Blob>(); // this tab only: the server keeps the long-lived copy

/** "Listen to this answer": natural voice with play/pause and speed; the browser voice if it is not available. */
export function useListen(text: string) {
  const { settings } = useSettings();
  const [state, setState] = useState<ListenState>("idle");
  const [usingBrowser, setUsingBrowser] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const run = useRef(0); // ignores a clip that arrives after Stop
  const browser = useSpeech();
  const rate = settings.speechRate;

  const release = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);
  const stop = useCallback(() => {
    run.current += 1;
    release();
    browser.stop();
    setUsingBrowser(false);
    setState("idle");
  }, [release, browser]);

  const play = useCallback(async () => {
    const mine = ++run.current;
    release();
    browser.stop();
    setUsingBrowser(false);
    setState("loading");
    if (SHOWCASE) {
      if (browser.supported) {
        setUsingBrowser(true);
        browser.speak(text);
        setState("playing");
      } else setState("idle");
      return;
    }
    const key = `${settings.voice}|${text}`;
    try {
      let blob = clips.get(key);
      if (!blob) {
        blob = await getSpeech(text, settings.voice);
        clips.set(key, blob);
      }
      if (mine !== run.current) return;
      const a = new Audio();
      url.current = URL.createObjectURL(blob);
      a.src = url.current;
      a.playbackRate = rate;
      a.onended = () => setState("idle");
      a.onerror = () => setState("idle");
      audio.current = a;
      await a.play();
      if (mine === run.current) setState("playing");
    } catch {
      if (mine !== run.current) return;
      release();
      if (speechSupported()) {
        setUsingBrowser(true);
        browser.speak(text);
        setState("playing");
      } else setState("idle");
    }
  }, [text, settings.voice, rate, release, browser]);

  const pause = useCallback(() => {
    if (usingBrowser) {
      window.speechSynthesis.pause();
    } else audio.current?.pause();
    setState("paused");
  }, [usingBrowser]);
  const resume = useCallback(() => {
    if (usingBrowser) {
      window.speechSynthesis.resume();
    } else void audio.current?.play();
    setState("playing");
  }, [usingBrowser]);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = rate;
  }, [rate]);
  useEffect(
    () => () => {
      run.current += 1;
      release();
    },
    [release],
  );
  // the browser voice cannot change speed mid-sentence (it stays at 0.95); when it finishes we are idle
  const shown: ListenState =
    usingBrowser && state === "playing" && !browser.speaking ? "idle" : state;
  return { state: shown, play, pause, resume, stop, usingBrowser };
}
