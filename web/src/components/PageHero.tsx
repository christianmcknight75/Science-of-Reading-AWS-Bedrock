import type { ReactNode } from "react";
import { PageTitle } from "../app/router";

/** The one sky banner at the top of a screen. Text on sky is always ink. */
export function PageHero({
  eyebrow,
  title,
  children,
  actions,
  aside,
}: {
  eyebrow?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  /** decorative art (Wren) shown on the right from tablet width up */
  aside?: ReactNode;
}) {
  return (
    <header className="rh-hero rh-rise relative overflow-hidden px-6 py-7 sm:px-9 sm:py-9">
      <div className="relative flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 max-w-3xl flex-1">
          {eyebrow && <p className="mb-1 text-sm font-semibold text-sky-ink">{eyebrow}</p>}
          <PageTitle className="font-heading text-[clamp(1.75rem,3.2vw,2.75rem)] font-extrabold leading-[1.05] tracking-[-0.03em]">
            {title}
          </PageTitle>
          {children && <div className="mt-3 text-base">{children}</div>}
        </div>
        {actions && (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">{actions}</div>
        )}
      </div>
      {aside && (
        <div
          aria-hidden="true"
          className="no-print pointer-events-none absolute -bottom-3 right-6 hidden md:block"
        >
          {aside}
        </div>
      )}
    </header>
  );
}
