"""WCAG 2 contrast ratio and APCA lightness contrast (Lc), used to check the helper colours."""

from __future__ import annotations


def _rgb(hex_: str) -> tuple[int, int, int]:
    h = hex_.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def luminance(hex_: str) -> float:
    def lin(c: int) -> float:
        v = c / 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (lin(c) for c in _rgb(hex_))
    return float(0.2126 * r + 0.7152 * g + 0.0722 * b)


def wcag(a: str, b: str) -> float:
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def apca(text: str, background: str) -> float:
    """APCA-W3 0.0.98G-4g (absolute Lc, text colour on background colour)."""

    def y(hex_: str) -> float:
        r, g, b = _rgb(hex_)
        return float(
            (r / 255) ** 2.4 * 0.2126729
            + (g / 255) ** 2.4 * 0.7151522
            + (b / 255) ** 2.4 * 0.072175
        )

    def soft(v: float) -> float:
        return v if v >= 0.022 else v + (0.022 - v) ** 1.414

    yt, yb = soft(y(text)), soft(y(background))
    if abs(yb - yt) < 0.0005:
        return 0.0
    if yb > yt:  # dark text on a lighter background
        sapc = (yb**0.56 - yt**0.57) * 1.14
        out = 0.0 if sapc < 0.1 else sapc - 0.027
    else:
        sapc = (yb**0.65 - yt**0.62) * 1.14
        out = 0.0 if sapc > -0.1 else sapc + 0.027
    return float(abs(out * 100))
