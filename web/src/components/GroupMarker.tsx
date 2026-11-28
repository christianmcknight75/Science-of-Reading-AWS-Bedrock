import type { Color } from "../api";

// A group's colour key also has a shape, so the marker never depends on colour alone.
const LOOK: Record<Color, { bg: string; clip: string; radius?: string }> = {
  sky: { bg: "#2032C4", clip: "none", radius: "3px" }, // square
  butter: { bg: "#F59E0B", clip: "none", radius: "99px" }, // circle
  coral: { bg: "#FF8A6B", clip: "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)" }, // diamond
  mint: { bg: "#0E8A5F", clip: "polygon(50% 4%, 100% 96%, 0 96%)" }, // triangle
  violet: { bg: "#7A4DE0", clip: "polygon(25% 5%, 75% 5%, 100% 50%, 75% 95%, 25% 95%, 0 50%)" }, // hexagon
  navy: { bg: "#0B1033", clip: "polygon(50% 0, 100% 38%, 82% 100%, 18% 100%, 0 38%)" }, // pentagon
};
export const COLORS = Object.keys(LOOK) as Color[];
export const colorHex = (c: Color) => (LOOK[c] ?? LOOK.sky).bg;
export const COLOR_SHAPE: Record<Color, string> = {
  sky: "square",
  butter: "circle",
  coral: "diamond",
  mint: "triangle",
  violet: "hexagon",
  navy: "pentagon",
};

export function GroupMarker({ color, size = 10 }: { color: Color; size?: number }) {
  const l = LOOK[color] ?? LOOK.sky;
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0"
      style={{
        width: size,
        height: size,
        background: l.bg,
        clipPath: l.clip,
        borderRadius: l.radius,
      }}
    />
  );
}
