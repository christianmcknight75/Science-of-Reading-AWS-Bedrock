"""`make demo` must launch the API with the same model settings as `make demo-api`."""

import re
from pathlib import Path

MAKEFILE = Path(__file__).resolve().parents[2] / "Makefile"
KEYS = [
    "MODEL_SET",
    "BEDROCK_REGION",
    "BEDROCK_GENERATION_MODEL_ID",
    "BEDROCK_CLAIM_CHECK_MODEL_ID",
    "AUTH_MODE",
    "QA_ENABLED",
    "DAILY_MODEL_CALL_CAP",
    "CORS_ORIGINS",
    "AWS_PROFILE",
]


def _recipe(target: str) -> str:
    text = MAKEFILE.read_text()
    m = re.search(rf"^{re.escape(target)}:.*\n((?:\t.*\n|[ \t]*\n)+)", text, re.M)
    assert m, f"target {target} not found"
    return m.group(1).replace("\\\n", " ")


def _settings(target: str) -> dict[str, str]:
    recipe = _recipe(target)
    out = {}
    for k in KEYS:
        m = re.search(rf"\b{k}=(\S+)", recipe)
        if m:
            out[k] = m.group(1)
    return out


def test_demo_launch_matches_demo_api():
    api, launch = _settings("demo-api"), _settings("_demo-launch")
    assert api["MODEL_SET"] == "hub_target"
    assert api["BEDROCK_REGION"] == "us-east-1"
    for k, v in api.items():
        assert launch.get(k) == v, f"{k}: demo-api={v!r} but _demo-launch={launch.get(k)!r}"
