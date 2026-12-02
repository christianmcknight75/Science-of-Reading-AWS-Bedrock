"""Verifier: nothing reaches a teacher unless it passes all three checks.

(a) every cited passage_id was retrieved for this request (anything else is a fabricated citation);
(b) the claim's quote appears verbatim in one of its cited passages;
(c) a model check says each claim is supported by its cited passages.
Quote-only sources (CC BY-NC-ND) get a stricter rule: a claim may rest on one only as an exact
quotation. The quote must appear word for word in that passage; the claim text is then replaced by
the passage's own words in quotation marks plus the attribution, so a paraphrase can never be shown.
Unsupported claims are removed. If too little remains, the engine falls back to the honest
"not enough research" reply. The checks fail closed: a failed or garbled model check removes the
claims it could not confirm.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from .llm import LLM, LLMError
from .prompt import CHECK_SYSTEM, CHECK_TOOL, build_check_prompt
from .schemas import Claim, Passage

MIN_QUOTE_WORDS = 3
MIN_KEPT_FRACTION = 0.5

_QUOTES = str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "})


def normalize(text: str) -> str:
    """Whitespace and typographic quote/dash variants are equal. Nothing else is (case counts).

    PDF line-wrap hyphens ("famil- iar" → "familiar") are rejoined before comparison so that
    model-generated quotes for hyphenated words still match their source passage.
    """
    t = text.translate(_QUOTES)
    t = re.sub(r"(\w)-\s+(\w)", r"\1\2", t)  # rejoin PDF line-break hyphens ("famil- iar")
    return re.sub(r"\s+", " ", t).strip()


def quote_in(quote: str, passage_text: str) -> bool:
    q = normalize(quote)
    return len(q.split()) >= MIN_QUOTE_WORDS and q in normalize(passage_text)


def exact_span(quote: str, passage_text: str) -> str | None:
    """The passage's own words for `quote` (same match rule as quote_in), or None.

    Whitespace and typographic quote/dash variants count as equal for matching, but what is returned
    is the source's text as written, so a quotation shows exactly what the source says."""
    q = normalize(quote)
    if len(q.split()) < MIN_QUOTE_WORDS:
        return None
    chars: list[str] = []
    where: list[int] = []  # index in passage_text of each normalized character
    gap = True  # collapses whitespace runs and drops leading whitespace, like normalize()
    for i, ch in enumerate(passage_text.translate(_QUOTES)):
        if ch.isspace():
            if not gap:
                chars.append(" ")
                where.append(i)
            gap = True
        else:
            chars.append(ch)
            where.append(i)
            gap = False
    pos = "".join(chars).find(q)
    if pos < 0:
        return None
    return passage_text[where[pos] : where[pos + len(q) - 1] + 1]


_AUTHOR = re.compile(r"(?:^|,\s*|&\s*)([A-Z][^,&()]*?),\s*(?:[A-Z]\.[\s-]*)+")
_YEAR = re.compile(r"\((\d{4})[a-z]?\)")


def short_credit(p: Passage) -> str:
    """'Hiebert, 2024' / 'Smith & Lee, 2024' / 'Pennell et al., 2024' for inline use.
    The full attribution stays in the sources panel. Falls back to the source title and year."""
    text = p.attribution or ""
    year = _YEAR.search(text)
    head = text[: year.start()] if year else text
    names = [m.group(1).strip() for m in _AUTHOR.finditer(head)]
    when = year.group(1) if year else (str(p.year) if p.year else "")
    if not names:  # "Smith (2024), ..." or an unusual format: use the words before the year
        lead = head.strip(" ,.(")
        if lead and len(lead) <= 60:
            return f"{lead}, {when}" if when else lead
        return f"{p.source_title}, {when}" if when else p.source_title
    who = (
        names[0]
        if len(names) == 1
        else (f"{names[0]} & {names[1]}" if len(names) == 2 else f"{names[0]} et al.")
    )
    return f"{who}, {when}" if when else who


def quote_only_text(span: str, p: Passage) -> str:
    """How a quote-only source is shown: its exact words in quotation marks, then a short credit.
    (The full attribution is shown with the source, never dropped.)"""
    return f"\u201c{span}\u201d ({short_credit(p)})"


@dataclass
class VerifierResult:
    kept: list[Claim] = field(default_factory=list)
    removed: list[dict[str, str]] = field(default_factory=list)
    fabricated_citations: int = 0
    quote_mismatches: int = 0
    quote_only_paraphrases: int = (
        0  # claims that tried to rest on a quote-only source without quoting it
    )
    unsupported: int = 0
    contradicted_passage_ids: list[str] = field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    total_claims: int = 0
    step_verdicts: dict[int, str] = field(default_factory=dict)  # class-step index -> verdict

    @property
    def ok(self) -> bool:
        return bool(self.kept) and len(self.kept) / self.total_claims >= MIN_KEPT_FRACTION

    def summary(self) -> dict[str, Any]:
        return {
            "ok": self.ok,
            "total_claims": self.total_claims,
            "kept": len(self.kept),
            "fabricated_citations": self.fabricated_citations,
            "quote_mismatches": self.quote_mismatches,
            "quote_only_paraphrases": self.quote_only_paraphrases,
            "unsupported": self.unsupported,
            "removed": self.removed,
        }


def verify(
    claims: list[Claim],
    retrieved: dict[str, Passage],
    *,
    llm: LLM,
    model_id: str,
    max_tokens: int,
    steps: list[str] | None = None,
) -> VerifierResult:
    res = VerifierResult(total_claims=len(claims))
    candidates: list[Claim] = []
    for c in claims:
        valid = [pid for pid in dict.fromkeys(c.passage_ids) if pid in retrieved]
        res.fabricated_citations += len(set(c.passage_ids)) - len(valid)
        if not valid:
            res.removed.append({"claim": c.text, "reason": "no retrieved passage cited"})
            continue
        quoted = [pid for pid in valid if retrieved[pid].quote_only]
        if quoted:
            plain = [pid for pid in valid if not retrieved[pid].quote_only]
            if any(quote_in(c.quote, retrieved[pid].text) for pid in plain):
                # our own wording stands on the open sources; the quote-only one is dropped
                valid = plain
            else:
                shown = _quote_only_claim(c, quoted, retrieved)
                if shown is not None:
                    candidates.append(shown)
                    continue
                res.quote_only_paraphrases += 1
                res.removed.append(
                    {"claim": c.text, "reason": "quote-only source not quoted word for word"}
                )
                continue
        if not any(quote_in(c.quote, retrieved[pid].text) for pid in valid):
            res.quote_mismatches += 1
            res.removed.append({"claim": c.text, "reason": "quote not found verbatim"})
            continue
        candidates.append(Claim(c.text, valid, c.quote))
    if candidates:
        _claim_check(candidates, retrieved, res, llm, model_id, max_tokens, steps)
    return res


def _quote_only_claim(c: Claim, quoted: list[str], retrieved: dict[str, Passage]) -> Claim | None:
    """The claim as it will be shown: the exact words from a quote-only passage, in quotation marks
    with the attribution. None when the claim's quote is not word for word in any of them."""
    for pid in quoted:
        span = exact_span(c.quote, retrieved[pid].text)
        if span is not None:
            return Claim(quote_only_text(span, retrieved[pid]), [pid], span, quote_only=True)
    return None


def _claim_check(
    candidates: list[Claim],
    retrieved: dict[str, Passage],
    res: VerifierResult,
    llm: LLM,
    model_id: str,
    max_tokens: int,
    steps: list[str] | None = None,
) -> None:
    verdicts: dict[int, str] = {}
    try:
        out = llm.converse(
            model_id=model_id,
            system=CHECK_SYSTEM,
            user=build_check_prompt(candidates, retrieved, steps),
            max_tokens=max_tokens,
            tool=CHECK_TOOL,
        )
        res.input_tokens += out.input_tokens
        res.output_tokens += out.output_tokens
        for item in (out.tool_input or {}).get("checks", []):
            if isinstance(item, dict) and isinstance(item.get("index"), int):
                verdicts[item["index"]] = str(item.get("verdict"))
        for item in (out.tool_input or {}).get("step_checks", []):
            if isinstance(item, dict) and isinstance(item.get("index"), int):
                res.step_verdicts[item["index"]] = str(item.get("verdict"))
    except LLMError:
        pass  # fail closed: no verdicts, so nothing is confirmed
    for i, c in enumerate(candidates):
        verdict = verdicts.get(i)
        if verdict == "supported":
            res.kept.append(c)
            continue
        res.unsupported += 1
        res.removed.append({"claim": c.text, "reason": verdict or "claim check unavailable"})
        if verdict == "contradicted":
            res.contradicted_passage_ids.extend(c.passage_ids)
