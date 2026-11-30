import type { Group, Support } from "../api";

/** "4 English learners", "a few reading well above", or the label alone. Never a count under 3. */
export function supportText(s: Support): string {
  const label = s.label;
  if (s.count != null && s.count >= 3)
    return `${s.count} ${label.charAt(0).toLowerCase()}${label.slice(1)}`.replace(
      /^(\d+) English/i,
      "$1 English",
    );
  if (s.few) return `A few ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  return label;
}
export function readersText(g: Pick<Group, "readers" | "readers_few">): string | null {
  if (g.readers != null && g.readers >= 3) return `${g.readers} readers`;
  return g.readers_few ? "A few readers" : null;
}
export const COMMON_SUPPORTS = [
  "English learners",
  "Reading well above",
  "One-to-one aide",
  "Co-taught",
  "Shorter turns",
  "Needs more repetition",
] as const;
