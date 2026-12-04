"""A stand-in model for local development while Bedrock is blocked (OPEN_QUESTIONS 15).

`LLM_MODE=fake` makes the API use this instead of Bedrock, so the whole stack (retrieval, verifier,
labels, decodability checker, accounts) can be driven end to end from the web app. It is NOT a
model: it quotes the first passage it is shown, word for word, so the real verifier passes it, and
everything it writes is labelled "[Fake model]". It refuses to run with Cognito auth.
"""

from __future__ import annotations

import json
import re
from typing import Any

from .decodable import DecodabilityChecker
from .llm import LLMResult, ToolSpec

LABEL = "[Fake model] "
_PASSAGE = re.compile(r'<passage id="([^"]+)"[^>]*>\n(.*?)\n</passage>', re.S)
_ASCII = re.compile(r"^[A-Za-z0-9 ,.;:!?'\"()\-]+$")
WORDS = (
    "cat sat mat pat sam tin pin sit pit nap map tap tip sip nip man pan can ran fan fat hat "
    "bat rat dad mad sad had hid did dig big pig fig fin sin win hit fit bit kit lap cap gap "
    "ham jam dim him hip lip rip zip bug hug mud rug sun fun run bun cup pup hot dot pot mop "
    "top hop cob job fox box six mix wet pet net men hen ten leg peg bed red fed beg"
).split()
FALLBACK = "Pat sat in a tin. It is a big tin. Pat has a hat."


def _first_quote(user: str) -> tuple[str, str] | None:
    """(passage id, 12 plain words) from the first passage that has such a stretch of text."""
    for pid, text in _PASSAGE.findall(user):
        words = text.split()
        for i in range(0, min(len(words) - 12, 250)):
            window = " ".join(words[i : i + 12])
            if _ASCII.match(window):
                return pid, window
    return None


def _allowed(user: str) -> tuple[list[str], list[str]]:
    sounds = re.search(r"Allowed sounds: (.*)", user)
    hearts = re.search(r"Allowed heart words: (.*)", user)
    return (
        [s.strip() for s in sounds.group(1).split(",") if s.strip()] if sounds else [],
        []
        if not hearts or hearts.group(1).strip() == "none"
        else [h.strip() for h in hearts.group(1).split(",") if h.strip()],
    )


def _story(user: str) -> dict[str, str]:
    """Short word-list sentences from words the checker accepts for the taught sounds."""
    sounds, hearts = _allowed(user)
    version = re.search(r"Version: (\d+)", user)
    start = (int(version.group(1)) - 1) * 5 if version else 0
    try:
        checker = DecodabilityChecker(sounds, hearts)
    except ValueError:
        return {"title": "Fake story", "text": FALLBACK}
    ok = [w for w in WORDS if checker.check(w).decodable]
    if len(ok) < 6:  # too few sounds: hand back something that may fail the check
        return {"title": "Fake story", "text": FALLBACK}
    picked = [ok[(start + i) % len(ok)] for i in range(9)]
    lines = [" ".join(picked[i : i + 3]).capitalize() + "." for i in range(0, 9, 3)]
    return {"title": "Fake story", "text": " ".join(lines)}


def _steps(user: str) -> list[dict[str, Any]]:
    return [
        {
            "title": f"{LABEL}Warm up",
            "minutes": 3,
            "body": "Say each sound, then have the group repeat it.",
            "sounds": ["s", "a", "t"],
        },
        {
            "title": f"{LABEL}Blend words",
            "minutes": 5,
            "body": "Slide a finger under the letters and blend the sounds.",
            "words": ["cat", "sat", "ship", "dog"],
            "tip": "Keep it quick and cheerful.",
            "alt": {"title": f"{LABEL}Sound boxes", "body": "Push one counter per sound."},
        },
        {
            "title": f"{LABEL}Read a story",
            "minutes": 4,
            "body": "Read a short story with the sounds you practised.",
        },
    ]


def _plan_sections(properties: dict[str, Any]) -> dict[str, Any]:
    """A valid lesson-plan idea for any template: text for every section id the schema lists."""
    item = properties["sections"]["items"]["properties"]
    slots = re.search(r"Only for these sections: (.*)$", item["claim_index"].get("description", ""))
    slot_ids = [x.strip() for x in slots.group(1).split(",")] if slots else []
    sections = []
    for sid in item["id"]["enum"]:
        entry: dict[str, Any] = {
            "id": sid,
            "text": f"{LABEL}Suggested text for {sid.replace('_', ' ')}.\nSecond line.",
            "say_this": f"{LABEL}Listen, then tell your partner what you heard.",
        }
        if slot_ids and sid == slot_ids[0]:
            entry["claim_index"] = 0
        sections.append(entry)
    adaptations: dict[str, Any] = {}
    for profile in properties.get("adaptations", {}).get("properties", {}):
        changes = [{"type": "accommodation", "text": f"{LABEL}Extra support for {profile}."}]
        if profile == "iep":
            changes.append({"type": "modification", "text": f"{LABEL}Fewer practice words."})
        adaptations[profile] = changes
    return {"sections": sections, "adaptations": adaptations}


def _activity() -> dict[str, Any]:
    return {
        "title": f"{LABEL}Sound sort",
        "summary": f"{LABEL}Sort words by the spelling you hear.",
        "how_it_runs": ["Put up two signs.", "Say a word.", "Everyone points to the sign."],
        "say_this": [f"{LABEL}Listen for the sound, then point to its team."],
        "words": ["cat", "sat", "mat", "pin", "sit", "tin", "map", "dip", "ship", "tap"],
        "walls": ["a", "i"],
        "you_will_need": "Two signs and some tape",
        "make_it_work": {
            "finishing_early": "They call the next word.",
            "english_learners": "Show a picture first.",
            "cant_move_around": "Hands up for a, hands down for i.",
        },
    }


def _custom_plan(properties: dict[str, Any], system: str) -> dict[str, Any]:
    skill_match = re.search(r"Write a lesson plan on '(.*?)' for grade", system)
    skill = skill_match.group(1) if skill_match else "the reading skill"
    heading_json = system.rsplit("Use plain text and line breaks. ", 1)[-1]
    try:
        headings = json.JSONDecoder().raw_decode(heading_json)[0]
    except (ValueError, IndexError):
        headings = {}
    examples = (
        ("rain", "play", "train", "day")
        if "vowel team" in skill.lower()
        else (
            ("ship", "shop", "fish", "dish")
            if "digraph" in skill.lower()
            else ("sat", "map", "tap", "mat")
        )
    )
    model, guided, independent, check = examples
    steps = iter(
        (
            f"Review: Ask learners to read two familiar words before introducing {skill}.",
            f"Model: Use {model} to show {skill}; underline the target letters and blend.",
            f"Guide: Read {guided} together and ask how the spelling shows {skill}.",
            f"Apply: Have learners read {independent} and underline the {skill} pattern.",
            f"Check: Ask learners to read {check} and explain which letters show {skill}.",
        )
    )
    custom: dict[str, Any] = {}
    for ident, schema in properties["custom_sections"]["properties"].items():
        heading = headings.get(ident, {}).get("heading", "the lesson").lower()
        if schema["type"] == "array":
            custom[ident] = [
                {
                    "minutes": 3,
                    "text": next(
                        steps,
                        f"Apply {skill}: Ask learners to compare two words "
                        "and explain the pattern.",
                    ),
                }
                for _ in range(schema["minItems"])
            ]
        elif "material" in heading or "prior" in heading or "supplies" in heading:
            custom[ident] = (
                f"Prepare letter cards and word cards for {model} and {guided} to teach {skill}. "
                "Check prerequisites by asking learners to blend two familiar words aloud."
            )
        elif any(word in heading for word in ("assess", "differentiat", "support", "evidence")):
            custom[ident] = (
                f"Support {skill} with sound boxes for {model}. "
                f"Extend by comparing {guided} and {check}. "
                "Check whether learners read at least three of four target examples."
            )
        elif "review" in heading or "checklist" in heading:
            custom[ident] = (
                f"Confirm {skill} is in the phonics sequence.\n"
                f"Check that {independent} uses taught sounds.\n"
                "Check the exit task and verify citations before teaching."
            )
        else:
            custom[ident] = (
                f"For {skill}, learners will read {model} and {guided}, mark the pattern, "
                "and explain how the letters represent the sound."
            )
    return {
        "custom_sections": {
            key: (LABEL + value if isinstance(value, str) else value)
            for key, value in custom.items()
        }
    }


def _idea(properties: dict[str, Any], user: str) -> dict[str, Any]:
    if "how_it_runs" in properties:
        return _activity()
    if "sections" in properties:
        return _plan_sections(properties)
    if "steps" in properties:
        return {"steps": _steps(user)}
    if "try_it" in properties:
        return {
            "try_it": {"text": f"{LABEL}Sort picture cards by their first sound.", "minutes": 5}
        }
    if "short_idea" in properties:
        shape = {
            "title": f"{LABEL}Sound sweep",
            "minutes": 10,
            "steps": ["Say a sound.", "Blend."],
            "need": "Letter cards",
        }
        return {
            "remember_sounds": [{"letter": "s", "hint": "snake"}],
            "remember_tip": f"{LABEL}Keep practice short.",
            "idea": shape,
            "short_idea": {**shape, "minutes": 5},
            "if_stuck": f"{LABEL}Slow down and model it.",
            "if_easy": f"{LABEL}Add a harder word.",
            "for_english_learners": f"{LABEL}Use pictures for each word.",
        }
    return {}


class LocalFakeLLM:
    def converse(
        self, *, model_id: str, system: str, user: str, max_tokens: int, tool: ToolSpec
    ) -> LLMResult:
        if tool.name == "submit_checks":
            n = user.count("<claim index=")
            checks = [{"index": i, "verdict": "supported"} for i in range(n)]
            steps = re.findall(r'<step index="(\d+)">(.*?)</step>', user, re.S)
            step_checks = [
                {
                    "index": int(i),
                    "verdict": "contradicts" if "guess" in t.lower() else "consistent",
                }
                for i, t in steps
            ]
            return LLMResult({"checks": checks, "step_checks": step_checks}, "", 400, 40)
        if tool.name == "submit_story":
            return LLMResult(_story(user), "", 200, 60)
        quote = _first_quote(user)
        if quote is None:
            return LLMResult({"answerable": False, "claims": []}, "", 300, 10)
        pid, window = quote
        claim = {"text": f'{LABEL}A source says: "{window}"', "passage_ids": [pid], "quote": window}
        payload: dict[str, Any] = {"answerable": True, "claims": [claim]}
        if tool.name == "submit_answer":
            payload["steps"] = [
                {"text": f"{LABEL}Try a 5-minute warm-up with your group.", "minutes": 5}
            ]
        else:
            props = tool.schema.get("properties", {}).get("idea", {}).get("properties", {})
            payload["idea"] = (
                _custom_plan(props, system) if "custom_sections" in props else _idea(props, user)
            )
        return LLMResult(payload, "", 3000, 200)
