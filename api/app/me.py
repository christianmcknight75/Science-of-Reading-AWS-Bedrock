"""The signed-in teacher's own settings, profile and set-up progress. Kept on the account.
Nothing here is about a student, and no admin endpoint reads it."""

from __future__ import annotations

from functools import cache
from pathlib import Path
from typing import Annotated, Any, Literal

import psycopg
import yaml
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from .config import Settings, get_settings
from .features import BadInput
from .grades import enabled_grades
from .groups import Conn, Red, User
from .privacy import clean_text
from .style import STYLES

router = APIRouter(prefix="/api/me")
Cfg = Annotated[Settings, Depends(get_settings)]
COLORS_PATH = Path(__file__).resolve().parents[2] / "config" / "helper_colors.yaml"
AnswerStyle = Literal["straight", "explain", "kid_friendly"]
TextSize = Literal["small", "medium", "large", "xlarge"]


@cache
def helper_config() -> dict[str, Any]:
    data = yaml.safe_load(COLORS_PATH.read_text())
    if not isinstance(data, dict):
        raise ValueError("helper_colors.yaml: expected a mapping")
    return data


def color_keys() -> list[str]:
    return [c["key"] for c in helper_config()["colors"]]


class HelperColor(BaseModel):
    key: str
    label: str
    hex: str


class SettingsOut(BaseModel):
    helper_name: str
    helper_color: str
    answer_style: AnswerStyle
    text_size: TextSize
    read_aloud: bool
    high_contrast: bool
    language: Literal["en"]
    voice_input: bool  # what the teacher chose and the flag allows
    voice_available: bool  # false while VOICE_INPUT_ENABLED is off: hide the controls
    helper_colors: list[HelperColor]
    suggested_names: list[str]
    answer_styles: dict[str, str]


class SettingsIn(BaseModel):
    helper_name: str | None = Field(default=None, min_length=1, max_length=20)
    helper_color: str | None = None
    answer_style: AnswerStyle | None = None
    text_size: TextSize | None = None
    read_aloud: bool | None = None
    high_contrast: bool | None = None
    language: Literal["en"] | None = None  # English only for now (OPEN_QUESTIONS 37)
    voice_input: bool | None = None

    @field_validator("helper_color")
    @classmethod
    def _known_color(cls, v: str | None) -> str | None:
        if v is not None and v not in color_keys():
            raise ValueError("Pick one of the helper colours.")
        return v


def _row(conn: psycopg.Connection[dict[str, Any]], owner: str) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM teacher_settings WHERE owner = %s", (owner,)).fetchone()
    if row is None:
        row = conn.execute(
            "INSERT INTO teacher_settings (owner) VALUES (%s) RETURNING *", (owner,)
        ).fetchone()
    if row is None:
        raise RuntimeError("the database returned no row")
    return row


def _settings_out(row: dict[str, Any], s: Settings) -> SettingsOut:
    cfg = helper_config()
    return SettingsOut(
        helper_name=row["helper_name"],
        helper_color=row["helper_color"],
        answer_style=row["answer_style"],
        text_size=row["text_size"],
        read_aloud=row["read_aloud"],
        high_contrast=row["high_contrast"],
        language=row["language"],
        voice_input=bool(row["voice_input"]) and s.voice_input_enabled,
        voice_available=s.voice_input_enabled,
        helper_colors=[HelperColor(**c) for c in cfg["colors"]],
        suggested_names=list(cfg["suggested_names"]),
        answer_styles={k: v[0] for k, v in STYLES.items()},
    )


@router.get("/settings", response_model=SettingsOut)
def get_my_settings(user: User, conn: Conn, s: Cfg) -> SettingsOut:
    row = _row(conn, user)
    conn.commit()
    return _settings_out(row, s)


@router.put("/settings", response_model=SettingsOut)
def put_my_settings(body: SettingsIn, user: User, conn: Conn, red: Red, s: Cfg) -> SettingsOut:
    cfg = helper_config()
    _row(conn, user)
    changes = body.model_dump(exclude_none=True)
    name = changes.get("helper_name")
    if name is not None:
        name = " ".join(name.split())
        if name not in cfg["suggested_names"] and name != cfg["default_name"]:
            try:  # a free-text name: the same name check as every other text box
                name = clean_text(red, name, limit=20)
            except BadInput as exc:
                raise HTTPException(422, str(exc)) from exc
        if not name:
            raise HTTPException(422, "Please give your helper a name.")
        changes["helper_name"] = name
    if not s.voice_input_enabled:
        changes.pop("voice_input", None)  # the flag is off: nothing is stored
    if {"helper_name", "helper_color", "answer_style"} & changes.keys():
        changes["helper_saved"] = True
    if changes:
        cols = ", ".join(f"{k} = %s" for k in changes)
        conn.execute(
            f"UPDATE teacher_settings SET {cols}, updated_at = now() WHERE owner = %s",  # noqa: S608
            [*changes.values(), user],
        )
    row = _row(conn, user)
    conn.commit()
    return _settings_out(row, s)


# ------------------------------------------------------------------ profile and set-up progress
class ProfileIn(BaseModel):
    job_role: str | None = Field(default=None, max_length=60)
    grades: list[str] | None = Field(default=None, max_length=6)


class Step(BaseModel):
    id: Literal["details", "grades", "helper", "classes"]
    label: str
    done: bool


class Onboarding(BaseModel):
    steps: list[Step]
    done_count: int
    total: int
    finished: bool
    next_step: str | None
    banner: str | None  # "finish_setup" while anything is left, for the home banner
    grades: list[str]
    job_role: str | None


@router.put("/profile", response_model=Onboarding)
def put_profile(body: ProfileIn, user: User, conn: Conn, red: Red) -> Onboarding:
    _row(conn, user)
    if body.job_role is not None:
        try:
            role = clean_text(red, body.job_role, limit=60)
        except BadInput as exc:
            raise HTTPException(422, str(exc)) from exc
        conn.execute(
            "UPDATE teacher_settings SET job_role = %s, details_done = true, updated_at = now() "
            "WHERE owner = %s",
            (role or None, user),
        )
    if body.grades is not None:
        on = enabled_grades()
        if not body.grades or any(g not in on for g in body.grades):
            raise HTTPException(422, "Please pick at least one grade from the list.")
        ordered = [g for g in on if g in body.grades]
        conn.execute(
            "UPDATE teacher_settings SET grades = %s, updated_at = now() WHERE owner = %s",
            (ordered, user),
        )
    conn.commit()
    return _onboarding(conn, user)


def _onboarding(conn: psycopg.Connection[dict[str, Any]], owner: str) -> Onboarding:
    row = _row(conn, owner)
    n = conn.execute("SELECT count(*) AS n FROM groups WHERE owner = %s", (owner,)).fetchone()
    done = {
        "details": bool(row["details_done"]),
        "grades": bool(row["grades"]),
        "helper": bool(row["helper_saved"]),
        "classes": bool(n and int(n["n"]) > 0),
    }
    labels = {
        "details": "Your details",
        "grades": "Grades you teach",
        "helper": "Your helper",
        "classes": "Your classes",
    }
    steps = [Step(id=k, label=labels[k], done=v) for k, v in done.items()]  # type: ignore[arg-type]
    left = [s.id for s in steps if not s.done]
    return Onboarding(
        steps=steps,
        done_count=len(steps) - len(left),
        total=len(steps),
        finished=not left,
        next_step=left[0] if left else None,
        banner=None if not left else "finish_setup",
        grades=list(row["grades"]),
        job_role=row["job_role"],
    )


@router.get("/onboarding", response_model=Onboarding)
def get_onboarding(user: User, conn: Conn) -> Onboarding:
    out = _onboarding(conn, user)
    conn.commit()
    return out
