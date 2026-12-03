"""Reads config/models.yaml. Model IDs live there (or in an env override), never in code."""

from __future__ import annotations

import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

log = logging.getLogger(__name__)

CONFIG_ENV = "SOR_MODELS_CONFIG"
DEFAULT_PATH = Path(__file__).resolve().parents[2] / "config" / "models.yaml"


@lru_cache(maxsize=1)
def load() -> dict[str, Any]:
    data = yaml.safe_load(Path(os.environ.get(CONFIG_ENV, DEFAULT_PATH)).read_text())
    if not isinstance(data, dict) or "models" not in data:
        raise ValueError("models config: expected a 'models' section")
    return data


MODEL_SET_ENV = "MODEL_SET"  # "current" (default) or "hub_target"


def model_set() -> str:
    chosen = os.environ.get(MODEL_SET_ENV, "current")
    if chosen not in ("current", "hub_target"):
        raise ValueError(f"{MODEL_SET_ENV} must be 'current' or 'hub_target', not {chosen!r}")
    return chosen


def region() -> str:
    if model_set() == "hub_target":
        hub = load().get("hub_target", {})
        env = str(hub.get("region_env", "BEDROCK_REGION"))
        return os.environ.get(env) or str(hub.get("default_region", "us-east-1"))
    return str(load().get("region", "us-east-1"))


def use_backup_check() -> bool:
    """True only when the config (or its env switch) says so. A failure never turns it on."""
    if model_set() != "hub_target":
        return False
    hub = load().get("hub_target", {})
    env = os.environ.get(str(hub.get("use_backup_env", "BEDROCK_USE_BACKUP_CHECK")))
    if env is not None and env.strip() != "":
        return env.strip().lower() in ("1", "true", "yes", "on")
    return bool(hub.get("use_backup_claim_check", False))


def prompt_caching() -> bool:
    """Cache the fixed system prompt. Off unless config or PROMPT_CACHING says otherwise."""
    env = os.environ.get("PROMPT_CACHING")
    if env is not None:
        return env.strip().lower() in ("1", "true", "yes", "on")
    return bool(load().get("prompt_caching", False))


def model(role: str) -> dict[str, Any]:
    """The entry for a role, with `id` replaced by its env override when one is set."""
    if model_set() == "hub_target":
        actual = role
        if role == "claim_check" and use_backup_check():
            actual = "backup_claim_check"
            log.warning(
                "model switch: claim check is using the BACKUP model (%s), not %s",
                load()["hub_target"]["models"][actual].get("name"),
                load()["hub_target"]["models"][role].get("name"),
            )
        entry = dict(load().get("hub_target", {}).get("models", {}).get(actual, {}))
        if not entry:
            return _current(role)
        value = os.environ.get(str(entry.get("id_env", "")), "")
        if not value:
            raise ValueError(
                f"MODEL_SET=hub_target needs {entry.get('id_env')} (id from `make bedrock-check`"
                f" for {entry.get('name')}). See docs/architecture/BEDROCK_SWITCH.md."
            )
        entry["id"] = value
        return entry
    return _current(role)


def _current(role: str) -> dict[str, Any]:
    entry: dict[str, Any] = dict(load()["models"][role])
    override = entry.get("env_override")
    if override and os.environ.get(override):
        entry["id"] = os.environ[override]
    return entry


def model_id(role: str) -> str:
    from .config import get_settings

    settings = get_settings()
    if settings.llm_mode == "gemini" and role in {"generation", "claim_check"}:
        return settings.gemini_model
    return str(model(role)["id"])
