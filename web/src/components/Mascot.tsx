// "Wren": the little bird who reads (docs/design/sky/wren.svg). Decorative only: always aria-hidden.
// Rules (docs/design/DESIGN_RULES.md): only on the logo, the home banner, the new-group preview,
// loading, empty and "no research" screens, and sign-in. Never inside an answer or next to a
// citation or evidence label. Only on sky or white, never on the app's own blues.
export type MascotState = "idle" | "thinking" | "pointing" | "nothing";

import { HELPER_COLORS } from "../api";
import { useHelper } from "../app/helper";

const NAVY = "#0B1033";
const INK = "#0B1033";
const BLUE = "#2032C4";
const WING = "#2E44E0";

export function Mascot({
  state = "idle",
  size = 120,
  className = "",
  bob = true,
  testId = "mascot",
  color,
}: {
  state?: MascotState;
  size?: number;
  className?: string;
  /** off for the small logo, so it never moves on its own there */
  bob?: boolean;
  testId?: string;
  /** preview a helper colour (set-up screen) instead of the saved one */
  color?: string;
}) {
  const saved = useHelper();
  const hex = color ? (HELPER_COLORS.find((c) => c.key === color)?.hex ?? saved.hex) : saved.hex;
  const helper = { color: color ?? saved.color, hex };
  // The body follows the helper's colour. A Cobalt helper gets midnight wings so the book and
  // wings never blend into the body.
  const body = helper.color === "midnight" ? NAVY : helper.hex;
  const blue = helper.color === "cobalt" ? INK : BLUE;
  const wing = helper.color === "cobalt" ? "#3A4A8C" : WING;
  const look =
    state === "thinking"
      ? { x: 3, y: -4 }
      : state === "pointing"
        ? { x: 4, y: 0 }
        : state === "nothing"
          ? { x: 0, y: 5 }
          : { x: 0, y: 0 };
  const tilt = state === "thinking" ? -6 : state === "nothing" ? 3 : 0;
  return (
    <svg
      viewBox="0 0 220 220"
      width={size}
      height={size}
      className={className}
      data-testid={testId}
      data-helper-color={helper.color}
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="110" cy="206" rx="58" ry="6" fill={INK} opacity=".22" />
      <g className={state === "idle" && bob ? "wren-bob" : undefined}>
        <g transform={`rotate(${tilt} 110 150)`}>
          {/* tail wing (left), body, crest, belly */}
          <path d="M64 168c-18 6-34 2-44-8 18 2 30-4 38-12z" fill={blue} />
          <path
            d="M110 52c42 0 68 30 68 74 0 44-30 70-68 70s-68-26-68-70c0-44 26-74 68-74z"
            fill={body}
          />
          <path
            d="M104 54c-2-10 2-18 10-20-1 6 1 10 4 12 3-6 9-8 14-6-5 3-7 9-8 16z"
            fill="#FFD86B"
          />
          <path
            d="M110 104c26 0 42 18 42 42 0 26-18 44-42 44s-42-18-42-44c0-24 16-42 42-42z"
            fill="#F4F6FA"
          />
          <ellipse cx="78" cy="116" rx="8" ry="5" fill="#FF8A6B" opacity=".85" />
          <ellipse cx="142" cy="116" rx="8" ry="5" fill="#FF8A6B" opacity=".85" />
          {/* eyes */}
          <g className="wren-eyes">
            <circle cx="92" cy="96" r="13" fill="#fff" />
            <circle cx="128" cy="96" r="13" fill="#fff" />
            <circle cx={93 + look.x} cy={101 + look.y} r="6.5" fill={INK} />
            <circle cx={127 + look.x} cy={101 + look.y} r="6.5" fill={INK} />
            <circle cx={95 + look.x} cy={98.5 + look.y} r="2.2" fill="#fff" />
            <circle cx={129 + look.x} cy={98.5 + look.y} r="2.2" fill="#fff" />
          </g>
          {/* brows: relaxed, or worried (inner ends up) when there is nothing to find */}
          <path
            d={
              state === "nothing"
                ? "M79 88 L101 77M141 88 L119 77"
                : "M80 82q10-6 20-2M140 82q-10-6-20-2"
            }
            stroke="#4E5BD6"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
          {/* beak */}
          <path
            d="M103 112q7-3 14 0l-7 9z"
            fill="#FFB020"
            stroke="#FFB020"
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </g>
        {/* open book */}
        <path d="M60 156q26-10 50 4 24-14 50-4v34q-26-10-50 4-24-14-50-4z" fill={blue} />
        <path d="M65 159q22-8 43 3v28q-21-10-43-3z" fill="#fff" />
        <path d="M155 159q-22-8-43 3v28q21-10 43-3z" fill="#fff" />
        <path
          d="M72 169q14-4 30 1M72 177q14-4 30 1M118 170q16-5 30-1M118 178q16-5 30-1"
          stroke="#C3CAF5"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
        {/* wings: the right one lifts to point */}
        <path d="M58 140c-12 6-14 24-4 34 9 0 15-8 15-18 0-9-5-15-11-16z" fill={wing} />
        <g transform={state === "pointing" ? "rotate(-48 158 146)" : undefined}>
          <path d="M162 140c12 6 14 24 4 34-9 0-15-8-15-18 0-9 5-15 11-16z" fill={wing} />
        </g>
        {state === "thinking" && (
          <g fill={blue}>
            <circle className="wren-dot" cx="168" cy="52" r="5" />
            <circle
              className="wren-dot"
              cx="184"
              cy="38"
              r="5"
              style={{ animationDelay: "0.2s" }}
            />
            <circle
              className="wren-dot"
              cx="200"
              cy="24"
              r="5"
              style={{ animationDelay: "0.4s" }}
            />
          </g>
        )}
      </g>
    </svg>
  );
}

/** The small Wren with the product name's logo mark (no bobbing). */
export function WrenLogo({ size = 34 }: { size?: number }) {
  return <Mascot size={size} bob={false} testId="mascot-logo" />;
}
