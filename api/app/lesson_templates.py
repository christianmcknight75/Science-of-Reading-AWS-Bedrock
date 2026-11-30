"""Lesson plan templates, loaded from config/lesson_templates/*.yaml (see the README there)."""

from __future__ import annotations

from functools import cache
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel

DIR = Path(__file__).resolve().parents[2] / "config" / "lesson_templates"
FieldType = Literal["short_text", "long_text", "list", "objective", "standards"]


class TemplateSection(BaseModel):
    id: str
    heading: str
    help: str
    type: FieldType
    minutes: int | None = None
    group: str | None = None
    layout: Literal["half"] | None = None
    role: list[str] = []
    research_slot: bool = False


class Template(BaseModel):
    id: str
    name: str
    description: str
    export: Literal["bda", "gradual_release", "simple"]
    sections: list[TemplateSection]


@cache
def load_all() -> dict[str, Template]:
    out: dict[str, Template] = {}
    for path in sorted(DIR.glob("*.yaml")):
        t = Template.model_validate(yaml.safe_load(path.read_text()))
        if t.id != path.stem:
            raise ValueError(f"{path.name}: id must match the file name")
        if len({s.id for s in t.sections}) != len(t.sections):
            raise ValueError(f"{path.name}: duplicate section id")
        out[t.id] = t
    return out


def get(template_id: str) -> Template | None:
    return load_all().get(template_id)
