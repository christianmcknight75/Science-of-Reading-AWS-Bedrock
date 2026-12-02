"""`make start` uses the Hub-approved model settings; start-practice only swaps the model."""

import re
from pathlib import Path

MAKEFILE = Path(__file__).resolve().parents[2] / "Makefile"


def _recipe(target: str) -> str:
    text = MAKEFILE.read_text()
    m = re.search(rf"^{re.escape(target)}:.*\n((?:\t.*\n|[ \t]*\n)+)", text, re.M)
    assert m, f"target {target} not found"
    return m.group(1).replace("\\\n", " ")


def test_launch_uses_the_hub_model_set_and_region() -> None:
    r = _recipe("_launch")
    assert "MODEL_SET=hub_target" in r
    assert "BEDROCK_REGION=us-east-1" in r
    assert "CORS_ORIGINS=http://localhost:5173" in r
    assert "--port 5173" in r
    assert "LLM_MODE=$(LLM)" in r


def test_start_is_real_and_practice_is_fake_and_both_use_launch() -> None:
    start = _recipe("start")
    assert "_launch LLM=bedrock" in start
    assert "sor-dev" in start  # the AWS login check
    practice = _recipe("start-practice")
    assert "_launch LLM=fake" in practice
    assert "aws " not in practice  # practice mode never touches AWS


def test_old_demo_targets_are_gone() -> None:
    text = MAKEFILE.read_text()
    assert not re.search(r"^(demo|_demo)[\w-]*:", text, re.M)
