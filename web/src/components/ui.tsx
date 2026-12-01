import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "../app/router";
import { Icon } from "./Icon";

// Sky theme (docs/design/DESIGN_RULES.md): navy primary buttons (never white text on saturated blue),
// cards edged with an inset hairline, status always as a word.
type Variant = "primary" | "secondary" | "quiet" | "butter";
type Size = "normal" | "classroom";

const base =
  "inline-flex items-center justify-center gap-2 rounded-row font-semibold text-center leading-tight disabled:cursor-not-allowed disabled:opacity-60";
const sizes: Record<Size, string> = {
  normal: "min-h-target min-w-target px-5 py-2",
  classroom: "min-h-classroom min-w-classroom px-7 py-3 text-xl",
};
const variants: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-ink-soft",
  secondary:
    "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)] hover:bg-tint",
  quiet: "text-primary underline hover:text-primary-hover",
  butter: "bg-butter text-ink hover:brightness-95",
};
export const buttonClass = (variant: Variant = "secondary", size: Size = "normal") =>
  `${base} ${sizes[size]} ${variants[variant]}`;

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: string;
}
export function Button({ variant, size, icon, className = "", children, ...rest }: BtnProps) {
  return (
    <button type="button" className={`${buttonClass(variant, size)} ${className}`} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function LinkButton({
  to,
  query,
  variant,
  size,
  icon,
  className = "",
  children,
}: {
  to: string;
  query?: Record<string, string | undefined>;
  variant?: Variant;
  size?: Size;
  icon?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link to={to} query={query} className={`${buttonClass(variant, size)} rh-press ${className}`}>
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}

/** A toggle that says its state in words and with a check mark, not only with color. */
export function ToggleChip({
  pressed,
  onClick,
  children,
  className = "",
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex min-h-target min-w-target items-center justify-center gap-1 rounded-row px-4 font-semibold ${
        pressed
          ? "bg-tint text-info shadow-[inset_0_0_0_2px_var(--color-primary)]"
          : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)]"
      } ${className}`}
    >
      {pressed && <Icon name="check" className="h-4 w-4" />}
      {children}
    </button>
  );
}

const TONES = {
  plain: "bg-surface",
  tint: "bg-tint",
  warm: "bg-warm",
  navy: "bg-ink text-white",
} as const;

export function Card({
  children,
  className = "",
  as: Tag = "section",
  tone = "plain",
  interactive = false,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article";
  tone?: keyof typeof TONES;
  interactive?: boolean;
  "aria-labelledby"?: string;
}) {
  return (
    <Tag
      className={`rh-card rounded-card p-5 sm:p-6 ${TONES[tone]} ${interactive ? "rh-interactive" : ""} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}

const BADGE = {
  info: "bg-info-bg text-info",
  ok: "bg-ok-bg text-ok",
  warn: "bg-warn-bg text-warn",
  plain: "bg-tint-2 text-ink-soft",
  ink: "bg-ink text-white",
  butter: "bg-butter text-ink",
  // old names still used by restyled screens
  primary: "bg-info-bg text-info",
  idea: "bg-butter text-ink",
} as const;
/** A status chip. It always carries a word, so meaning never depends on colour. */
export function Badge({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: keyof typeof BADGE;
}) {
  return (
    <span
      className={`inline-block max-w-full rounded-full px-3 py-1 text-sm font-bold ${BADGE[tone]}`}
    >
      {children}
    </span>
  );
}

/** "‹ My classes": one back link above the page banner. */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-target items-center gap-1 text-sm font-semibold text-ink-soft hover:text-primary"
    >
      <Icon name="left" className="h-4 w-4" />
      {children}
    </Link>
  );
}

export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3 text-sm">
      <ol className="flex flex-wrap items-center gap-x-2">
        {items.map((it, i) => (
          <li key={it.label} className="flex items-center gap-x-2">
            {i > 0 && <span aria-hidden="true">›</span>}
            {it.to ? (
              <Link
                to={it.to}
                className="inline-flex min-h-target items-center text-primary underline"
              >
                {it.label}
              </Link>
            ) : (
              <span
                aria-current="page"
                className="inline-flex min-h-target items-center font-semibold"
              >
                {it.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Second-level navigation under the page title (Plan | Make a story | ...). */
export function SubNav({
  label,
  items,
  current,
}: {
  label: string;
  items: { label: string; to: string }[];
  current: string;
}) {
  return (
    <nav aria-label={label} className="mb-6 flex flex-wrap gap-2">
      {items.map((it) => (
        <Link
          key={it.to}
          to={it.to}
          aria-current={current === it.to ? "page" : undefined}
          className={`inline-flex min-h-target items-center rounded-row px-4 font-semibold ${
            current === it.to
              ? "bg-ink text-white"
              : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)] hover:bg-tint"
          }`}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}

export function ErrorMessage({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="rh-card flex flex-wrap items-center gap-3 rounded-card bg-warn-bg p-4 text-warn shadow-[inset_0_0_0_2px_var(--color-warn)]"
    >
      <Icon name="alert" className="h-6 w-6 shrink-0" />
      <p className="flex-1 font-semibold">{children}</p>
      {onRetry && (
        <Button onClick={onRetry} variant="secondary">
          Try again
        </Button>
      )}
    </div>
  );
}

export function ExampleChip() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-tint-2 px-2 py-0.5 text-sm font-semibold text-ink-soft">
      <Icon name="info" className="h-4 w-4" /> Example
    </span>
  );
}

/** Pulsing placeholder while content loads. aria-hidden so screen readers skip it. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`rh-pulse rounded-row bg-line ${className}`} />;
}
