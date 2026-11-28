import type { WordCheck } from "../api";
import { checkWord, type WordStatus } from "../lib/decode";

// Word marks use shape as well as color: solid underline = can sound out, dotted = tricky word,
// boxed = uses a sound they don't know yet. Screen readers get the same words in text.
const MARK: Record<WordStatus, string> = {
  ok: "",
  tricky: "border-b-[3px] border-dotted border-ink",
  unknown: "rounded-md bg-warn-bg px-1 text-warn shadow-[inset_0_0_0_2px_var(--color-warn)]",
};
const SR: Record<WordStatus, string> = {
  ok: "",
  tricky: " (tricky word, teach first)",
  unknown: " (uses a sound they don't know yet)",
};

/** Server status -> mark. A heart word is allowed but never shown as "can sound out". */
const fromServer = (c: WordCheck): WordStatus =>
  c.status === "decodable" ? "ok" : c.status === "heart_word" ? "tricky" : "unknown";

/**
 * Marks for each word. With the server's `checks` (same length and order as `words`) the marks are
 * the server's. Without them (nothing checked yet) the small client helper is only a fallback.
 */
export function checkStory(words: string[], known: Set<string>, checks?: WordCheck[] | null) {
  const server = checks && checks.length === words.length ? checks : null;
  const checked = words.map((w, i) => ({
    w,
    status: server ? fromServer(server[i]) : checkWord(w, known),
  }));
  const tricky = [
    ...new Set(
      checked
        .filter((c) => c.status === "tricky")
        .map((c) => c.w.replace(/[^A-Za-z]/g, "").toLowerCase()),
    ),
  ];
  return { checked, tricky, unknown: checked.filter((c) => c.status === "unknown").length };
}

/** The word with the highlighted sounds (like "ai" and "ay") picked out in butter. */
function Highlighted({ word, sounds }: { word: string; sounds: string[] }) {
  if (!sounds.length) return <>{word}</>;
  const re = new RegExp(
    `(${sounds
      .map((x) => x.replace(/[^a-z]/gi, ""))
      .filter(Boolean)
      .join("|")})`,
    "gi",
  );
  return (
    <>
      {word.split(re).map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rh-quote">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Decodable text: 24px, line-height 1.75, about 34 characters a line (docs/design/DESIGN_RULES.md). */
export function StoryText({
  words,
  known,
  checks,
  highlight = [],
  className = "text-2xl leading-[1.75] max-w-[34ch]",
}: {
  words: string[];
  known: Set<string>;
  checks?: WordCheck[] | null;
  /** sounds to pick out in every word, for example ["ai", "ay"] */
  highlight?: string[];
  className?: string;
}) {
  const { checked } = checkStory(words, known, checks);
  return (
    <p className={`font-body ${className}`} data-testid="story">
      {checked.map(({ w, status }, i) => (
        <span key={i}>
          <span className={`inline-block pb-0.5 ${MARK[status]}`} data-status={status}>
            <Highlighted word={w} sounds={highlight} />
            <span className="sr-only">{SR[status]}</span>
          </span>{" "}
        </span>
      ))}
    </p>
  );
}

export function MarksLegend() {
  return (
    <ul
      className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted"
      aria-label="What the marks mean"
    >
      <li className="flex items-center gap-2">
        <mark className="rh-quote" aria-hidden="true">
          ai
        </mark>{" "}
        sound you are practising
      </li>
      <li className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="inline-block w-6 border-b-[3px] border-dotted border-ink"
        />{" "}
        tricky word: teach first
      </li>
      <li className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="inline-block h-4 w-4 rounded bg-warn-bg shadow-[inset_0_0_0_2px_var(--color-warn)]"
        />{" "}
        uses a sound they don&apos;t know yet
      </li>
    </ul>
  );
}
