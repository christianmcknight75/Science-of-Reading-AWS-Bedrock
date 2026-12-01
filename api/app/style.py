"""Answer style: how the helper words things. It changes wording only. The citations, evidence
label and verifier never see it, so they behave the same for every style."""

from __future__ import annotations

STYLES: dict[str, tuple[str, str]] = {
    "straight": (
        "Straight to the point",
        "Keep the wording short and direct. No extra background.",
    ),
    "explain": (
        "Explain it to me",
        "Use a warm, plain tone. Add one short sentence of reasoning after each point.",
    ),
    "kid_friendly": (
        "Kid-friendly, I read it aloud",
        "Write short, simple sentences a teacher can read aloud to young children. "
        "Avoid jargon. Keep every claim exactly as supported by its passage.",
    ),
}


def system_with_style(system: str, style: str) -> str:
    label_hint = STYLES.get(style, STYLES["straight"])[1]
    rule = "Wording style (wording only; never change a claim, a quote or a citation)"
    return f"{system}\n\n{rule}: {label_hint}"


def style_of(conn: object, owner: str) -> str:
    """The teacher's chosen style ("straight" when none is saved or the lookup fails)."""
    try:
        row = conn.execute(  # type: ignore[attr-defined]
            "SELECT answer_style FROM teacher_settings WHERE owner = %s", (owner,)
        ).fetchone()
    except Exception:
        return "straight"
    return str(row["answer_style"]) if row else "straight"
