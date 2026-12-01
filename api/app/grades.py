"""Which grades are switched on (config/grades.yaml). The product is K-3 now and K-5 later."""

from __future__ import annotations

from functools import cache
from pathlib import Path
from typing import Any

import yaml
from fastapi import APIRouter, Depends

from .auth import require_user

PATH = Path(__file__).resolve().parents[2] / "config" / "grades.yaml"
router = APIRouter(prefix="/api")


@cache
def _file() -> dict[str, Any]:
    data = yaml.safe_load(PATH.read_text())
    if not isinstance(data, dict):
        raise ValueError("grades.yaml: expected a mapping")
    return data


def all_grades() -> list[str]:
    return [str(g) for g in _file()["grades"]]


def enabled_grades() -> list[str]:
    on = [str(g) for g in _file()["enabled_grades"]]
    return [g for g in all_grades() if g in on]


def check_grade(value: str) -> str:
    """Pydantic validator: only an enabled grade is accepted."""
    if value not in enabled_grades():
        raise ValueError("That grade is not available yet.")
    return value


@router.get("/grades")
def grades(user: str = Depends(require_user)) -> dict[str, list[str]]:
    return {"enabled": enabled_grades()}
