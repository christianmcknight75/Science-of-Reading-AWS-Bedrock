import * as Dialog from "@radix-ui/react-dialog";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { SourceOut } from "../api";
import { Badge, Button } from "./ui";

const TYPE_LABEL: Record<string, string> = {
  practice_guide: "practice guide",
  meta_analysis: "meta-analysis",
  study: "single study",
  practice_article: "practice article",
  foundational: "foundational report",
};
export const typeLabel = (t: string) => TYPE_LABEL[t] ?? t.replace("_", " ");
const isOwn = (s: SourceOut) => s.kind === "your_training";

/** Marks a teacher's own uploaded file: a word and a colour, so it is never taken for research. */
function OwnBadge() {
  return <Badge tone="ok">From your training</Badge>;
}

/** What a source is, in one line: the file for her own training, the year and type for research. */
function Kind({ s }: { s: SourceOut }) {
  if (isOwn(s)) return <>Your file: {s.file_name} · not research, no evidence label</>;
  return (
    <>
      {s.year ?? "n.d."} · {typeLabel(s.source_type)}
      {s.section ? ` · ${s.section}` : ""}
    </>
  );
}

interface Ctx {
  sources: SourceOut[];
  example: boolean;
  open: (n: number) => void;
}
export const SourcesContext = createContext<Ctx | null>(null);

/** Wrap an answer in this. Citation buttons and the source list open the same panel. */
export function SourcesScope({
  sources,
  example,
  children,
}: {
  sources: SourceOut[];
  example: boolean;
  children: ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const ctx = useMemo<Ctx>(
    () => ({
      sources,
      example,
      open: (n) => {
        returnTo.current = document.activeElement as HTMLElement | null;
        setActive(n);
      },
    }),
    [sources, example],
  );
  return (
    <SourcesContext.Provider value={ctx}>
      {children}
      <Dialog.Root
        open={active !== null}
        onOpenChange={(o) => {
          if (!o) setActive(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="rh-overlay no-print fixed inset-0 z-40 bg-black/50" />
          <Dialog.Content
            onCloseAutoFocus={(e) => {
              e.preventDefault(); // we opened from buttons, not a Dialog.Trigger
              returnTo.current?.focus();
            }}
            className="rh-panel no-print fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col overflow-y-auto rounded-l-card bg-surface p-5 shadow-float"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <Dialog.Title className="font-heading text-2xl font-bold">Sources</Dialog.Title>
              <Dialog.Close asChild>
                <Button icon="close" aria-label="Close sources">
                  Close
                </Button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="mb-4 text-muted">
              The exact passage each statement comes from. Open a source to read the full original.
            </Dialog.Description>
            {example && <ExampleNote />}
            <ol className="flex flex-col gap-4">
              {sources.map((s) => (
                <li key={s.n}>
                  <SourceCard source={s} active={s.n === active} />
                </li>
              ))}
            </ol>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </SourcesContext.Provider>
  );
}

const ExampleNote = () => (
  <p className="mb-4 rounded-lg bg-notice-bg p-3 text-sm text-notice-text">
    <strong>Example.</strong> These passages are sample text for trying the screens. They are not
    real quotations. In the live app this shows the exact words from the source.
  </p>
);

function Quoted({ text, quote }: { text: string; quote: string | null }) {
  const i = quote ? text.indexOf(quote) : -1;
  if (!quote || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rh-quote">
        <span className="sr-only">Exact words used start: </span>
        {quote}
        <span className="sr-only"> Exact words used end.</span>
      </mark>
      {text.slice(i + quote.length)}
    </>
  );
}

/** Only real web links are ever made clickable. */
function safeUrl(url: string | null | undefined): string | null {
  return url && /^https:\/\//i.test(url) ? url : null;
}

/** A source's title, linked to the original publication when we have a trustworthy address. */
export function SourceTitle({ title, url }: { title: string; url?: string | null }) {
  const href = safeUrl(url);
  if (!href) return <>{title}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-target items-center text-primary underline underline-offset-2 hover:text-primary-hover"
    >
      {title}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function SourceCard({ source: s, active }: { source: SourceOut; active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div
      ref={ref}
      className={`rounded-card p-4 ${active ? "shadow-[inset_0_0_0_2px_var(--color-primary)]" : "shadow-card"}`}
    >
      <h3 className="font-heading text-base font-semibold">
        <span className="mr-2 inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-info-bg px-2 text-sm text-info">
          <span className="sr-only">Source </span>
          {s.n}
        </span>
        <SourceTitle title={s.title} url={s.url} />
      </h3>
      {isOwn(s) && (
        <p className="mt-1">
          <OwnBadge />
        </p>
      )}
      <p className="mt-1 text-sm text-muted">
        <Kind s={s} />
      </p>
      {s.attribution && <p className="mt-2 text-sm text-muted">{s.attribution}</p>}
      <blockquote className={`mt-3 border-l-4 pl-3 ${isOwn(s) ? "border-ok" : "border-control"}`}>
        <Quoted text={s.passage_text} quote={s.quote} />
      </blockquote>
    </div>
  );
}

/** Numbered citation: opens the panel on that source. 48px so it is easy to tap. */
export function Citation({ n }: { n: number }) {
  const c = useContext(SourcesContext);
  const s = c?.sources.find((x) => x.n === n);
  if (!c || !s) return null;
  return (
    <button
      type="button"
      onClick={() => c.open(n)}
      aria-label={`Source ${n}: ${s.title}. Opens the exact passage.`}
      aria-haspopup="dialog"
      className="inline-flex min-h-target min-w-target items-center justify-center rounded-full bg-info-bg px-2 font-bold text-info hover:bg-tint-2"
    >
      {n}
    </button>
  );
}

export function Citations({ ns }: { ns: number[] }) {
  if (!ns.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-middle">
      <span className="sr-only">Sources:</span>
      {ns.map((n) => (
        <Citation key={n} n={n} />
      ))}
    </span>
  );
}

/** "Where this comes from": the always-visible list beside (or under) the answer. */
export function SourceList() {
  const c = useContext(SourcesContext);
  const id = useId();
  if (!c || c.sources.length === 0) return null;
  return (
    <aside aria-labelledby={id} className="rh-card rounded-card bg-surface p-5">
      <h2 id={id} className="font-heading text-lg font-semibold">
        Where this comes from
      </h2>
      <ol className="mt-3 flex flex-col gap-4">
        {c.sources.map((s) => (
          <li key={s.n} className="border-t border-line pt-3 first:border-0 first:pt-0">
            <p className="font-semibold">
              <span className="mr-1">{s.n}.</span>
              <SourceTitle title={s.title} url={s.url} />
            </p>
            {isOwn(s) && (
              <p className="mt-1">
                <OwnBadge />
              </p>
            )}
            <p className="text-sm text-muted">
              {isOwn(s) ? <Kind s={s} /> : `${s.year ?? "n.d."} · ${typeLabel(s.source_type)}`}
            </p>
            {s.attribution && <p className="mt-1 text-sm">{s.attribution}</p>}
            <Button
              onClick={() => c.open(s.n)}
              icon="search"
              className="mt-2"
              aria-haspopup="dialog"
              aria-label={`Show exact passage from source ${s.n}`}
            >
              Show exact passage
            </Button>
            <details className="mt-1 text-sm">
              <summary className="inline-flex min-h-target cursor-pointer items-center font-semibold text-primary underline">
                Why this source<span className="sr-only"> ({s.n})</span>
              </summary>
              {isOwn(s) ? (
                <p className="text-muted">
                  This is from a file you added to your own list of trainings. Only you can see it.
                  It is not research, and it never makes an answer more certain.
                </p>
              ) : (
                <p className="text-muted">
                  It is a {typeLabel(s.source_type).toLowerCase()}
                  {s.year ? ` from ${s.year}` : ""} in our approved library: its licence was checked
                  and a person approved it before it could be used in any answer.
                </p>
              )}
            </details>
          </li>
        ))}
      </ol>
    </aside>
  );
}
