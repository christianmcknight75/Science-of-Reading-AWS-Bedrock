import { useState, type FormEvent, type KeyboardEvent } from "react";
import { navigate } from "../app/router";
import { startAsk } from "../lib/pendingAsk";
import { Icon } from "./Icon";
import { VoiceButton } from "./VoiceButton";

/** The ask box: one input, one round button. Used on the Home banner and under an answer. */
export function AskForm({
  id = "just-ask",
  label = "Ask a question about teaching reading",
  initial = "",
  placeholder = "My first graders guess at words instead of sounding out…",
}: {
  id?: string;
  label?: string;
  initial?: string;
  placeholder?: string;
}) {
  const [q, setQ] = useState(initial);
  function submit(e: FormEvent | KeyboardEvent<HTMLInputElement>) {
    e.preventDefault();
    if (q.trim()) navigate("/ask", { r: startAsk(q.trim()) }); // never the words in the address
  }
  return (
    <form
      onSubmit={submit}
      role="search"
      aria-label="Ask a question"
      className="flex max-w-[560px] items-center gap-1.5 rounded-[20px] bg-surface p-1.5 shadow-[0_16px_30px_-20px_rgba(11,16,51,.5)]"
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          // Enter submits (explicit, in case a browser or extension blocks implicit submission)
          if (e.key === "Enter" && !e.nativeEvent.isComposing) submit(e);
        }}
        enterKeyHint="search"
        maxLength={1000}
        autoComplete="off"
        aria-describedby={`${id}-help`}
        placeholder={placeholder}
        className="min-h-target min-w-0 flex-1 rounded-row bg-transparent px-3.5 text-base text-ink placeholder:text-muted"
      />
      <VoiceButton onText={(t) => setQ((x) => `${x} ${t}`.trim())} />
      <button
        type="submit"
        aria-label="Ask"
        className="inline-flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[15px] bg-ink text-butter"
      >
        <Icon name="right" />
      </button>
      <span id={`${id}-help`} className="sr-only">
        Please do not type student names. Describe what you see instead.
      </span>
    </form>
  );
}
