"""Teacher settings, the helper colours (WCAG + APCA), answer style and set-up progress."""

from __future__ import annotations

import pytest

from app.contrast import apca, wcag
from app.me import helper_config
from app.style import STYLES, system_with_style
from tests.dbfix import Session, db, session  # noqa: F401  (fixtures)

A, B = "teacher-a@school.example", "teacher-b@school.example"
COLORS = helper_config()["colors"]
BACKGROUNDS = helper_config()["backgrounds"]


@pytest.mark.parametrize("color", COLORS, ids=lambda c: c["key"])
@pytest.mark.parametrize("bg", list(BACKGROUNDS), ids=str)
def test_every_helper_colour_is_readable_on_the_only_backgrounds_it_sits_on(
    color: dict[str, str], bg: str
) -> None:
    ratio, lc = wcag(color["hex"], BACKGROUNDS[bg]), apca(color["hex"], BACKGROUNDS[bg])
    assert ratio >= 4.5, f"{color['key']} on {bg}: WCAG {ratio:.2f}"
    assert lc >= 60, f"{color['key']} on {bg}: APCA Lc {lc:.0f}"


def test_the_mascot_never_sits_on_its_own_colour() -> None:
    forbidden = {"#2032C4", "#2E44E0"}  # the primary blues (design rules)
    assert not forbidden & set(BACKGROUNDS.values())
    for c in COLORS:
        assert c["hex"].upper() not in {b.upper() for b in BACKGROUNDS.values()}


def test_apca_matches_the_reference_value() -> None:
    assert round(apca("#000000", "#FFFFFF"), 1) == 106.0


def test_defaults_and_round_trip(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    d = c.get("/api/me/settings").json()
    assert d["helper_name"] == "Wren" and d["helper_color"] == "midnight"
    assert d["answer_style"] == "straight" and d["language"] == "en"
    assert d["voice_available"] is False and d["voice_input"] is False
    assert [x["key"] for x in d["helper_colors"]] == [
        "midnight", "pine", "plum", "cinnamon", "cobalt"
    ]  # fmt: skip
    r = c.put(
        "/api/me/settings",
        json={"helper_name": "Pip", "helper_color": "plum", "answer_style": "kid_friendly",
              "text_size": "large", "read_aloud": True, "high_contrast": True},
    )  # fmt: skip
    assert r.status_code == 200, r.text
    got = c.get("/api/me/settings").json()
    assert (got["helper_name"], got["helper_color"], got["answer_style"]) == (
        "Pip", "plum", "kid_friendly"
    )  # fmt: skip
    assert got["text_size"] == "large" and got["read_aloud"] and got["high_contrast"]
    assert session.as_(B).get("/api/me/settings").json()["helper_name"] == "Wren"  # per teacher


def test_bad_values_are_refused(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    assert c.put("/api/me/settings", json={"helper_name": "x" * 21}).status_code == 422
    assert c.put("/api/me/settings", json={"helper_color": "hotpink"}).status_code == 422
    assert c.put("/api/me/settings", json={"language": "es"}).status_code == 422
    assert c.put("/api/me/settings", json={"answer_style": "rude"}).status_code == 422
    r = c.put("/api/me/settings", json={"helper_name": "Jamal"})
    assert r.status_code == 422 and "names" in r.json()["detail"]


def test_voice_choice_is_ignored_while_the_flag_is_off(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    assert c.put("/api/me/settings", json={"voice_input": True}).json()["voice_input"] is False


def test_style_changes_wording_only() -> None:
    base = "SYSTEM"
    outs = {k: system_with_style(base, k) for k in STYLES}
    assert len(set(outs.values())) == 3 and all(o.startswith(base) for o in outs.values())
    assert all("never change a claim" in o for o in outs.values())


def test_onboarding_progress_and_the_banner(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    o = c.get("/api/me/onboarding").json()
    assert o["done_count"] == 0 and o["banner"] == "finish_setup" and o["next_step"] == "details"
    c.put("/api/me/profile", json={"job_role": "Classroom teacher"})
    o = c.put("/api/me/profile", json={"grades": ["2", "K"]}).json()
    assert o["grades"] == ["K", "2"] and o["done_count"] == 2 and o["next_step"] == "helper"
    c.put("/api/me/settings", json={"helper_name": "Hoot"})
    c.post("/api/classes", json={"name": "Grade 2 Homeroom", "grade": "2"})
    o = c.get("/api/me/onboarding").json()
    assert o["finished"] and o["banner"] is None and o["done_count"] == 4


def test_grades_four_and_five_cannot_be_picked(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    assert c.put("/api/me/profile", json={"grades": ["4"]}).status_code == 422
    assert c.put("/api/me/profile", json={"grades": []}).status_code == 422
