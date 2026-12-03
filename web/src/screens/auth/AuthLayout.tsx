import { SHOWCASE } from "../../api/showcase";
import type { ReactNode } from "react";
import { Link } from "../../app/router";
import { useSettings } from "../../app/settings";
import { Icon } from "../../components/Icon";
import { Logo } from "../../components/Logo";
import { Mascot, type MascotState } from "../../components/Mascot";

/** The small display controls on the public pages: text size, high contrast, language. */
export function DisplayControls() {
  const { settings, set } = useSettings();
  const sizes = ["normal", "large", "xl"] as const;
  const at = sizes.indexOf(settings.textSize);
  const btn =
    "inline-flex min-h-target min-w-target items-center justify-center rounded-row text-sm font-bold hover:bg-tint";
  return (
    <div className="flex flex-wrap items-center gap-1 text-sm text-muted">
      <span id="ts-label">Text size</span>
      <button
        type="button"
        className={btn}
        aria-describedby="ts-label"
        disabled={at === 0}
        onClick={() => set("textSize", sizes[at - 1])}
      >
        A-<span className="sr-only"> smaller text</span>
      </button>
      <button
        type="button"
        className={btn}
        aria-describedby="ts-label"
        disabled={at === 2}
        onClick={() => set("textSize", sizes[at + 1])}
      >
        A+<span className="sr-only"> bigger text</span>
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={settings.contrast === "high"}
        onClick={() => set("contrast", settings.contrast === "high" ? "standard" : "high")}
        className={`${btn} gap-1.5 px-2 font-semibold text-ink`}
      >
        <Icon name="info" className="h-4 w-4" />
        High contrast
      </button>
      <span className="px-2 font-semibold text-ink">English</span>
    </div>
  );
}

/** Split public layout: the form on the left, a sky panel with the helper on the right. */
export function AuthLayout({
  mascot = "idle",
  eyebrow,
  title,
  intro,
  children,
}: {
  mascot?: MascotState;
  eyebrow?: string;
  title: ReactNode;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid flex-1 md:grid-cols-2">
      <div className="flex flex-col gap-6 px-6 py-6 sm:px-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/signin" className="flex min-h-target items-center gap-2.5 text-ink">
            <Logo size={38} />
            <span className="flex flex-col leading-tight">
              <span className="font-heading text-lg font-extrabold tracking-[-0.02em]">
                Reading Helper
              </span>
              <span className="text-xs text-muted">Grades K–3</span>
            </span>
          </Link>
          <DisplayControls />
        </div>
        <div className="max-w-[460px]">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <div className="font-heading text-[clamp(2.2rem,4vw,3.2rem)] font-extrabold leading-tight tracking-[-0.03em]">
            {title}
          </div>
          <div className="mt-2 text-lg text-muted">{intro}</div>
          <div className="mt-6 flex flex-col gap-5">{children}</div>
        </div>
      </div>
      <aside
        aria-label="About Reading Helper"
        className="relative flex flex-col justify-center gap-6 overflow-hidden bg-sky px-8 py-12 sm:px-14"
      >
        <p className="max-w-md font-heading text-[clamp(1.6rem,2.6vw,2.2rem)] font-bold leading-tight text-ink">
          Training happens once. The questions keep coming all year.
        </p>
        <ul className="flex flex-col gap-3 text-lg">
          {[
            "Answers that name the source, the year and the page",
            SHOWCASE
              ? "Lesson plans drafted into ready-to-use templates"
              : "Lesson plans drafted into your school’s own template",
            "Activities you can run with the class tomorrow",
          ].map((t) => (
            <li key={t} className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface text-primary">
                <Icon name="check" className="h-4 w-4" />
              </span>
              {t}
            </li>
          ))}
        </ul>
        <div aria-hidden="true" className="mt-4 hidden self-end md:block">
          <Mascot state={mascot} size={150} />
        </div>
      </aside>
    </div>
  );
}
