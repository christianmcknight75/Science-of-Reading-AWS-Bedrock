import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { markActivityPresented, type ClassActivity } from "../api";
import { Link, PageTitle, navigate, useLocation } from "../app/router";
import { useSettings } from "../app/settings";
import { useSpeech } from "../app/speech";
import { Icon } from "../components/Icon";
import { ErrorMessage } from "../components/ui";
import { ActivityCard, useActivity } from "./Activities";

// Class board: projector setup, teacher view and board view for an activity.
// Board rules (docs/design/DESIGN_RULES.md): large type, buttons at least 64px, text size still
// works (everything is in rem), keys do the same as the buttons, and in two-screen mode the script
// and the answers stay on the laptop. The two windows talk through a BroadcastChannel on this
// device only: nothing is sent anywhere and nothing a student does is recorded.

type Mode = "one" | "two";
interface Sync {
  i: number;
  reveal: boolean;
  paused: boolean;
  elapsed: number; // seconds used so far
}
const DARK = "bg-[#0B1033] text-[#F4F6FC]";
const btn =
  "inline-flex min-h-classroom min-w-classroom items-center justify-center gap-2 rounded-[18px] px-7 text-xl font-bold";
const quiet = `${btn} bg-[#1E2757] text-white shadow-[inset_0_0_0_1px_#5F6794] hover:bg-[#2A3470]`;
const main = `${btn} bg-butter text-ink hover:brightness-95`;

function useBoardState(a: ClassActivity | null, listen: boolean) {
  const [s, setS] = useState<Sync>({ i: 0, reveal: false, paused: false, elapsed: 0 });
  const chan = useRef<BroadcastChannel | null>(null);
  const [connected, setConnected] = useState(false);
  const total = a?.board.items.length ?? 0;
  const left = Math.max(0, (a?.minutes ?? 0) * 60 - s.elapsed);
  useEffect(() => {
    if (!a || typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel(`rh-board-${a.id}`);
    chan.current = c;
    c.onmessage = (e: MessageEvent) => {
      if (e.data?.type === "state" && listen) setS(e.data.state as Sync);
      if (e.data?.type === "hello") setConnected(true);
      if (e.data?.type === "ping" && listen) c.postMessage({ type: "hello" });
    };
    if (!listen) c.postMessage({ type: "ping" });
    else c.postMessage({ type: "hello" });
    return () => c.close();
  }, [a, listen]);
  const push = useCallback((next: Sync) => {
    setS(next);
    chan.current?.postMessage({ type: "state", state: next });
  }, []);
  // the countdown runs on the controlling window and is copied to the board
  useEffect(() => {
    if (listen || s.paused || left <= 0) return;
    const t = window.setInterval(() => push({ ...s, elapsed: s.elapsed + 1 }), 1000);
    return () => window.clearInterval(t);
  }, [listen, s, push, left]);
  return { s, push, total, connected, left };
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

/** The word with the answer's letters marked. Marked in weight and underline too, not colour alone. */
function Word({
  word,
  mark,
  className = "",
}: {
  word: string;
  mark: string | null;
  className?: string;
}) {
  const at = mark ? word.indexOf(mark) : -1;
  if (at < 0 || !mark) return <span className={className}>{word}</span>;
  return (
    <span className={className}>
      {word.slice(0, at)}
      <mark className="rounded-md bg-butter px-1 text-ink underline decoration-4 underline-offset-8">
        {mark}
      </mark>
      {word.slice(at + mark.length)}
    </span>
  );
}

function Keys({ onNext, onBack, onReveal, onLeave }: Record<string, () => void>) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " || e.key === "ArrowRight") {
        e.preventDefault();
        onNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onBack();
      } else if (e.key === "r" || e.key === "R") onReveal();
      else if (e.key === "Escape") onLeave();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [onNext, onBack, onReveal, onLeave]);
  return null;
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md bg-black/15 px-2 py-0.5 text-sm font-bold text-inherit">
      {children}
    </kbd>
  );
}

export function BoardShell({ children }: { children: ReactNode }) {
  return <div className={`flex min-h-[calc(100vh-4rem)] flex-1 flex-col ${DARK}`}>{children}</div>;
}

function Loading({ error }: { error: string | null }) {
  return (
    <BoardShell>
      <div className="p-8">
        {error ? <ErrorMessage>{error}</ErrorMessage> : <p role="status">Loading the activity…</p>}
      </div>
    </BoardShell>
  );
}

// ---------------------------------------------------------------- projector setup
export function BoardSetup({ id }: { id: number }) {
  const { activity: a, error } = useActivity(id);
  const [mode, setMode] = useState<Mode>("one");
  const [problem, setProblem] = useState<string | null>(null);
  if (!a) return <Loading error={error} />;
  function start() {
    if (!a) return;
    void markActivityPresented(id).catch(() => undefined);
    if (mode === "one") {
      navigate(`/activities/${id}/board/show`, { mode: "one" });
      return;
    }
    const url = `${window.location.pathname}#/activities/${id}/board/show?mode=two`;
    const w = window.open(url, "rh-board", "popup");
    if (!w) {
      setProblem(
        "Your browser blocked the board window. Allow pop-ups for this page and try again.",
      );
      return;
    }
    navigate(`/activities/${id}/board/teacher`);
  }
  const card = (m: Mode, icon: string, title: string, text: string) => (
    <label
      className={`flex cursor-pointer flex-col gap-2 rounded-[22px] p-6 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-amber ${
        mode === m
          ? "bg-[#1E2757] shadow-[inset_0_0_0_3px_#A9DDFF]"
          : "bg-[#141B4D] shadow-[inset_0_0_0_1px_#5F6794]"
      }`}
    >
      <input
        type="radio"
        name="mode"
        className="sr-only"
        checked={mode === m}
        onChange={() => setMode(m)}
      />
      <span className="flex items-center justify-between text-2xl font-bold">
        <span className="flex items-center gap-3">
          <Icon name={icon} className="h-7 w-7 text-[#A9DDFF]" />
          {title}
        </span>
        {mode === m && (
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-butter text-ink">
            <Icon name="check" className="h-5 w-5" />
            <span className="sr-only">Chosen</span>
          </span>
        )}
      </span>
      <span className="text-lg text-[#D5DBF7]">{text}</span>
    </label>
  );
  return (
    <BoardShell>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-10">
        <p className="text-sm font-bold uppercase tracking-wide text-[#A9DDFF]">{a.title}</p>
        <PageTitle
          className="font-heading text-5xl font-extrabold leading-tight"
          title="Put this on the projector"
        >
          Put this on the projector
        </PageTitle>
        <p className="max-w-2xl text-xl text-[#D5DBF7]">
          Plug the laptop into the HDMI cable or cast to the board, then tell us how it is showing.
          We will size the board to match.
        </p>
        <fieldset>
          <legend className="sr-only">How is it showing?</legend>
          <div className="grid gap-4 md:grid-cols-2">
            {card(
              "one",
              "board",
              "One screen",
              "The projector mirrors your laptop, so the class sees whatever you see. The buttons stay on the board, large and few, and nothing of yours is on screen.",
            )}
            {card(
              "two",
              "users",
              "Two screens",
              "The board goes to the projector and your laptop keeps the teacher view: the script to read, the answer, and what is coming next. The class never sees it.",
            )}
          </div>
        </fieldset>
        {problem && (
          <p role="alert" className="rounded-row bg-warn-bg p-3 font-semibold text-warn">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-5">
          <button type="button" onClick={start} className={main}>
            Start the board <Icon name="right" />
          </button>
          <p className="text-[#D5DBF7]">
            Once it starts, <Kbd>space</Kbd> is the next word and <Kbd>Esc</Kbd> leaves.
          </p>
          <Link
            to={`/activities/${id}`}
            className="ml-auto inline-flex min-h-classroom items-center text-lg font-semibold text-white underline"
          >
            Back to the activity
          </Link>
        </div>
        <p className="max-w-2xl text-sm text-[#B9C2F0]">
          The board shows the word and the two walls, nothing else. Your name, your school and
          anything you have saved stay off it, and nothing a student does here is recorded.
        </p>
      </div>
    </BoardShell>
  );
}

// ---------------------------------------------------------------- board view
export function BoardView({ id }: { id: number }) {
  const { activity: a, error } = useActivity(id);
  const { query } = useLocation();
  const two = query.get("mode") === "two"; // the laptop controls this window
  const { settings, set } = useSettings();
  const { s, push, total, left } = useBoardState(a, two);
  const { speak, supported } = useSpeech();
  const leave = useCallback(() => {
    if (two) window.close();
    else navigate(`/activities/${id}`);
  }, [two, id]);
  const go = useCallback(
    (n: number) => push({ ...s, i: Math.max(0, Math.min(total - 1, n)), reveal: false }),
    [push, s, total],
  );
  if (!a) return <Loading error={error} />;
  const item = a.board.items[s.i];
  const walls = a.board.walls;
  const correct = item && walls.includes(item.answer) ? item.answer : null;
  const SIZES = ["normal", "large", "xl"] as const;
  const step = (d: number) =>
    set("textSize", SIZES[Math.max(0, Math.min(2, SIZES.indexOf(settings.textSize) + d))]);
  const wall = (w: string, side: "left" | "right") => {
    const hit = s.reveal && correct === w;
    return (
      <div
        className={`flex min-w-[9rem] flex-col items-center justify-center gap-3 rounded-[40px] px-10 py-8 ${
          hit
            ? "bg-[#3A3340] shadow-[inset_0_0_0_6px_#FFD86B]"
            : "bg-[#141B4D] shadow-[inset_0_0_0_1px_#5F6794]"
        }`}
      >
        <span
          className={`font-heading text-[clamp(4rem,11vw,14rem)] font-extrabold leading-none ${hit ? "text-butter" : "text-white"}`}
        >
          {w}
        </span>
        <span className="flex items-center gap-1 text-xl font-semibold text-[#D5DBF7]">
          {side === "left" && <Icon name="left" className="h-5 w-5" />}
          {side} wall
          {side === "right" && <Icon name="right" className="h-5 w-5" />}
          {hit && (
            <span className="ml-2 inline-flex items-center gap-1 text-butter">
              <Icon name="check" className="h-5 w-5" />
              Answer
            </span>
          )}
        </span>
      </div>
    );
  };
  return (
    <BoardShell>
      <Keys
        onNext={() => go(s.i + 1)}
        onBack={() => go(s.i - 1)}
        onReveal={() => push({ ...s, reveal: !s.reveal })}
        onLeave={leave}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5">
        <PageTitle className="text-2xl font-bold text-[#D5DBF7] outline-none" title={a.title}>
          {walls.length ? walls.join(" or ") : a.title}
        </PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex min-h-classroom items-center rounded-[18px] bg-[#1E2757] px-5 text-xl font-bold tabular"
            role="timer"
            aria-label="Time left"
          >
            {clock(left)}
          </span>
          <button type="button" className={quiet} onClick={() => step(-1)}>
            A-<span className="sr-only"> smaller text</span>
          </button>
          <button type="button" className={quiet} onClick={() => step(1)}>
            A+<span className="sr-only"> bigger text</span>
          </button>
          <button
            type="button"
            className={quiet}
            onClick={() => void document.documentElement.requestFullscreen?.()}
          >
            Full screen
          </button>
          <button type="button" className={quiet} onClick={leave}>
            <Kbd>Esc</Kbd> Leave
          </button>
        </div>
      </div>
      <div className="flex flex-1 flex-wrap items-center justify-center gap-8 px-6 py-8">
        {walls.length === 2 && wall(walls[0], "left")}
        <div
          className="flex min-w-[14rem] flex-col items-center gap-4 text-center"
          aria-live="polite"
        >
          <p className="text-xl font-bold uppercase tracking-[0.2em] text-[#A9DDFF]">Listen</p>
          {s.reveal && item ? (
            <>
              <Word
                word={item.word}
                mark={correct}
                className="font-heading text-[clamp(5rem,16vw,20rem)] font-extrabold leading-none"
              />
              <span className="inline-flex min-h-[3.5rem] items-center gap-2 rounded-full bg-butter px-6 text-2xl font-bold text-ink">
                <Icon name="check" className="h-6 w-6" />
                {correct ? `${correct} wall` : item.answer}
              </span>
            </>
          ) : (
            <>
              <span
                aria-hidden="true"
                className="font-heading text-[clamp(5rem,16vw,16rem)] font-extrabold leading-none text-[#5F6794]"
              >
                ?
              </span>
              <span className="sr-only">The word is hidden</span>
              {supported && !two && item && (
                <button type="button" className={quiet} onClick={() => speak(item.word)}>
                  <Icon name="speaker" /> Say the word
                </button>
              )}
            </>
          )}
        </div>
        {walls.length === 2 && wall(walls[1], "right")}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#2A3470] px-6 py-5">
        <div>
          <p className="text-lg font-semibold text-[#D5DBF7] tabular">
            Word {s.i + 1} of {total}
          </p>
          <div aria-hidden="true" className="mt-2 flex gap-1.5">
            {a.board.items.map((_, k) => (
              <span
                key={k}
                className={`h-2.5 rounded-full ${k === s.i ? "w-8 bg-butter" : k < s.i ? "w-2.5 bg-[#A9DDFF]" : "w-2.5 bg-[#5F6794]"}`}
              />
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={quiet}
            disabled={s.i === 0}
            onClick={() => go(s.i - 1)}
            aria-label="Back, left arrow"
          >
            <Icon name="left" /> <Kbd>←</Kbd>
          </button>
          <button
            type="button"
            className={quiet}
            aria-pressed={s.reveal}
            onClick={() => push({ ...s, reveal: !s.reveal })}
          >
            {s.reveal ? "Hide the spelling" : "Show the spelling"} <Kbd>R</Kbd>
          </button>
          <button
            type="button"
            className={main}
            disabled={s.i === total - 1}
            onClick={() => go(s.i + 1)}
          >
            Next word <Kbd>space</Kbd>
          </button>
        </div>
      </div>
      <p className="px-6 pb-3 text-xs text-[#B9C2F0]">
        Advisory only. This tool does not evaluate teachers or students, and stores no student
        information.
      </p>
    </BoardShell>
  );
}

// ---------------------------------------------------------------- teacher view (two screens)
export function TeacherView({ id }: { id: number }) {
  const { activity: a, error } = useActivity(id);
  const { s, push, total, connected, left } = useBoardState(a, false);
  const { speak, supported } = useSpeech();
  const stop = useCallback(() => navigate(`/activities/${id}`), [id]);
  const go = useCallback(
    (n: number) => push({ ...s, i: Math.max(0, Math.min(total - 1, n)), reveal: false }),
    [push, s, total],
  );
  const openBoard = () =>
    window.open(
      `${window.location.pathname}#/activities/${id}/board/show?mode=two`,
      "rh-board",
      "popup",
    );
  if (!a) return <Loading error={error} />;
  const item = a.board.items[s.i];
  const next = a.board.items[s.i + 1];
  const correct = item && a.board.walls.includes(item.answer) ? item.answer : null;
  const line = a.say_this[0] ?? "";
  const card = "rounded-[22px] bg-surface p-5 text-ink shadow-card";
  return (
    <div className="flex flex-1 flex-col gap-4 p-4 sm:p-6">
      <Keys
        onNext={() => go(s.i + 1)}
        onBack={() => go(s.i - 1)}
        onReveal={() => push({ ...s, reveal: !s.reveal })}
        onLeave={stop}
      />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <PageTitle className="font-heading text-2xl font-extrabold" title="Teacher view">
            Teacher view
          </PageTitle>
          <p className="text-sm text-muted">
            {a.title}, {a.class_name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {connected ? (
            <span className="inline-flex min-h-target items-center gap-2 rounded-full bg-ok-bg px-4 text-sm font-bold text-ok">
              <Icon name="check" className="h-4 w-4" />
              Board is on the projector
            </span>
          ) : (
            <button
              type="button"
              onClick={openBoard}
              className="inline-flex min-h-target items-center rounded-full bg-warn-bg px-4 text-sm font-bold text-warn"
            >
              Board not open. Open the board
            </button>
          )}
          <span
            className="inline-flex min-h-target items-center rounded-row bg-surface px-4 font-bold tabular shadow-card"
            role="timer"
            aria-label="Time left"
          >
            {clock(left)}
          </span>
          <button
            type="button"
            className="inline-flex min-h-target items-center rounded-row bg-surface px-4 font-semibold shadow-card"
            onClick={() => push({ ...s, paused: !s.paused })}
            aria-pressed={s.paused}
          >
            {s.paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className="inline-flex min-h-target items-center gap-1 rounded-row bg-surface px-4 font-semibold shadow-card"
            onClick={stop}
          >
            <Icon name="close" className="h-4 w-4" /> Stop presenting
          </button>
        </div>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-4">
          <section className={card} aria-labelledby="now-h">
            <h2 id="now-h" className="text-xs font-bold uppercase tracking-wide text-muted">
              On the board now
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <p className="font-heading text-[clamp(3rem,8vw,5rem)] font-extrabold leading-none">
                {item?.word}
              </p>
              <span className="rounded-full bg-info-bg px-4 py-2 text-lg font-bold text-info">
                Answer: {correct ? `${correct} wall` : item?.answer}
              </span>
              {supported && item && (
                <button
                  type="button"
                  onClick={() => speak(item.word)}
                  className="inline-flex min-h-target items-center gap-2 rounded-row bg-tint px-4 font-semibold text-info"
                >
                  <Icon name="speaker" className="h-4 w-4" /> Hear it
                </button>
              )}
            </div>
            <p className="mt-1 text-sm text-muted">
              {s.reveal
                ? "The class can see the spelling."
                : "The class cannot see the spelling yet."}
            </p>
            {line && (
              <div className="mt-4 rounded-row bg-warm p-4">
                <p className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-notice-text">
                  Say this
                  {supported && (
                    <button
                      type="button"
                      onClick={() => speak(line)}
                      className="inline-flex min-h-target items-center gap-1 rounded-row bg-warm-2 px-3 font-semibold normal-case"
                    >
                      <Icon name="speaker" className="h-4 w-4" /> Hear it first
                    </button>
                  )}
                </p>
                <p className="mt-1 text-xl">“{line}”</p>
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-3">
                <button
                  type="button"
                  className="inline-flex min-h-classroom items-center gap-2 rounded-[18px] bg-tint-2 px-6 text-lg font-bold"
                  disabled={s.i === 0}
                  onClick={() => go(s.i - 1)}
                >
                  <Icon name="left" /> Back
                </button>
                <button
                  type="button"
                  className="inline-flex min-h-classroom items-center gap-2 rounded-[18px] bg-tint px-6 text-lg font-bold text-info shadow-[inset_0_0_0_1px_var(--color-sky-ink)]"
                  aria-pressed={s.reveal}
                  onClick={() => push({ ...s, reveal: !s.reveal })}
                >
                  {s.reveal ? "Hide the spelling" : "Show the spelling"}
                </button>
              </div>
              <button
                type="button"
                className="inline-flex min-h-classroom items-center gap-2 rounded-[18px] bg-ink px-8 text-xl font-bold text-white"
                disabled={s.i === total - 1}
                onClick={() => go(s.i + 1)}
              >
                Next word <Icon name="right" />
              </button>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-sm text-muted">
              <p className="tabular">
                Word {s.i + 1} of {total}
              </p>
              <p>{next ? `Up next: ${next.word}` : "That is the last word"}</p>
            </div>
          </section>
          <p className="flex items-center gap-2 rounded-row bg-surface p-3 text-sm shadow-card">
            <Icon name="board" className="h-5 w-5 shrink-0" />
            The class sees the word and the two walls. This page, the answer and the script stay on
            your laptop. Keys: <Kbd2>space</Kbd2> next, <Kbd2>←</Kbd2> back, <Kbd2>R</Kbd2>{" "}
            spelling, <Kbd2>Esc</Kbd2> leave.
          </p>
        </div>
        <aside className="flex flex-col gap-4" aria-label="Help for this activity">
          <section className={card}>
            <h2 className="font-heading text-lg font-bold">Make it work for everyone</h2>
            <dl className="mt-2 flex flex-col gap-2 text-sm">
              <div>
                <dt className="font-bold">Finishing early</dt>
                <dd>{a.make_it_work.finishing_early}</dd>
              </div>
              <div>
                <dt className="font-bold">English learners</dt>
                <dd>{a.make_it_work.english_learners}</dd>
              </div>
              <div>
                <dt className="font-bold">Cannot move around</dt>
                <dd>{a.make_it_work.cant_move_around}</dd>
              </div>
            </dl>
          </section>
          <section className={card}>
            <h2 className="font-heading text-lg font-bold">You will need</h2>
            <p className="mt-1 text-sm">{a.you_will_need}</p>
            <button
              type="button"
              onClick={() => window.print()}
              className="mt-2 inline-flex min-h-target items-center gap-2 rounded-row bg-tint px-4 font-semibold text-info"
            >
              <Icon name="print" className="h-4 w-4" /> Print the word cards
            </button>
          </section>
          <details className={card}>
            <summary className="flex min-h-target cursor-pointer items-center font-heading text-lg font-bold">
              Why this works
            </summary>
            <p className="text-sm">{a.why_this_works.text}</p>
            <p className="mt-1 text-sm text-muted">{a.why_this_works.note}</p>
          </details>
          <details className={card}>
            <summary className="flex min-h-target cursor-pointer items-center font-heading text-lg font-bold">
              All {total} words
            </summary>
            <ol className="mt-1 list-decimal pl-5 text-sm">
              {a.board.items.map((w) => (
                <li key={w.word}>
                  {w.word} ({w.answer})
                </li>
              ))}
            </ol>
          </details>
        </aside>
      </div>
      <section className="print-only" aria-hidden="true">
        <h2>{a.title}: word cards</h2>
        <ul>
          {a.words_to_call.map((w) => (
            <li key={w} style={{ fontSize: "48pt" }}>
              {w}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
const Kbd2 = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded-md bg-tint-2 px-1.5 py-0.5 text-xs font-bold">{children}</kbd>
);

// ---------------------------------------------------------------- an activity on its own page
export function ActivityPage({ id }: { id: number }) {
  const { activity: a, error } = useActivity(id);
  const memo = useMemo(() => a, [a]);
  if (!memo)
    return error ? (
      <ErrorMessage>{error}</ErrorMessage>
    ) : (
      <p role="status">Loading the activity…</p>
    );
  return (
    <>
      <PageTitle className="sr-only" title={memo.title}>
        {memo.title}
      </PageTitle>
      <ActivityCard a={memo} />
      <div className="no-print flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate(`/activities/${id}/board`)}
          className="inline-flex min-h-target items-center gap-2 rounded-row bg-ink px-5 font-semibold text-white"
        >
          <Icon name="board" /> Show on the class board
        </button>
        <Link
          to="/activities"
          className="inline-flex min-h-target items-center px-4 font-semibold text-primary underline"
        >
          Build another activity
        </Link>
      </div>
    </>
  );
}
