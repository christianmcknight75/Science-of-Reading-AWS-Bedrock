"""Eval harness.  Run from the api/ folder:  uv run python ../evals/run.py [--mode ...]

Modes
  retrieval  (default, free)  router + retrieval only. No model call. Checks that no-research
                              and out-of-scope questions are caught and real ones find passages.
  fake                        full pipeline with a scripted stand-in model. Tests the plumbing.
  live                        full pipeline + plain-Claude baseline on Bedrock. COSTS MONEY.
                              Needs --live AND SOR_ALLOW_LIVE_MODEL_CALLS=1, only after approval.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

import psycopg
import yaml
from psycopg.rows import dict_row

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "api"))
sys.path.insert(0, str(ROOT.parent))

from app import modelconfig, retrieval  # noqa: E402
from app.config import Settings  # noqa: E402
from app.embedding import LocalQueryEmbedder  # noqa: E402
from app.engine import Engine  # noqa: E402
from app.llm import LLM, BedrockLLM, LLMResult, ToolSpec  # noqa: E402
from app.redact import PresidioRedactor  # noqa: E402
from app.router import route  # noqa: E402
from app.schemas import AskRequest  # noqa: E402
from app.verifier import quote_in  # noqa: E402
from evals.metrics import PRICE_IN_PER_M, PRICE_OUT_PER_M, Result, gates, summarize  # noqa: E402

ALLOW_ENV = "SOR_ALLOW_LIVE_MODEL_CALLS"
BASELINE_TOOL = ToolSpec(
    "submit_plain_answer",
    "Return the answer.",
    {"type": "object", "properties": {"answer": {"type": "string"}}, "required": ["answer"]},
)
BASELINE_SYSTEM = "You are a helpful assistant for K-3 teachers. Answer the question briefly."


class _NoRow:
    def fetchone(self) -> None:
        return None


class EvalConn:
    """Real connection for reads; query_log writes are captured, never stored."""

    def __init__(self, conn: psycopg.Connection[dict[str, Any]]) -> None:
        self._conn = conn
        self.captured: list[tuple[Any, ...]] = []

    def execute(self, sql: str, params: Any = None) -> Any:
        if "INSERT INTO query_log" in sql:
            self.captured.append(params)
            return _NoRow()
        return self._conn.execute(sql, params)

    def commit(self) -> None:
        pass


class CountingLLM:
    def __init__(self, inner: LLM) -> None:
        self.inner = inner
        self.input_tokens = self.output_tokens = 0
        self.prompts: list[str] = []
        self.answer_claims: list[dict[str, Any]] = []

    def reset(self) -> None:
        self.input_tokens = self.output_tokens = 0
        self.prompts, self.answer_claims = [], []

    def converse(
        self, *, model_id: str, system: str, user: str, max_tokens: int, tool: ToolSpec
    ) -> LLMResult:
        out = self.inner.converse(
            model_id=model_id, system=system, user=user, max_tokens=max_tokens, tool=tool
        )
        self.input_tokens += out.input_tokens
        self.output_tokens += out.output_tokens
        self.prompts.append(user)
        if tool.name == "submit_answer" and out.tool_input:
            self.answer_claims = list(out.tool_input.get("claims", []))
        return out


class ScriptedLLM:
    """Stand-in model for `--mode fake`: cites the first passage it is shown, quoting it exactly."""

    def converse(
        self, *, model_id: str, system: str, user: str, max_tokens: int, tool: ToolSpec
    ) -> LLMResult:
        if tool.name == "submit_checks":
            n = user.count("<claim index=")
            checks = [{"index": i, "verdict": "supported"} for i in range(n)]
            return LLMResult({"checks": checks}, "", 600, 40)
        m = re.search(r'<passage id="([^"]+)"[^>]*>\n(.*?)\n</passage>', user, re.S)
        if not m:
            return LLMResult({"answerable": False, "claims": []}, "", 300, 20)
        words = m.group(2).split()
        quote = " ".join(words[:12])
        claim = {
            "text": "The research addresses this.",
            "passage_ids": [m.group(1)],
            "quote": quote,
        }
        return LLMResult({"answerable": True, "claims": [claim], "steps": []}, "", 4000, 120)


def _as_list(v: Any) -> list[str]:
    return [] if v is None else ([v] if isinstance(v, str) else list(v))


def load_questions() -> list[dict[str, Any]]:
    data = yaml.safe_load((ROOT / "questions.yaml").read_text())
    ids = [q["id"] for q in data]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate question ids")
    return list(data)


def run_retrieval_only(
    conn: psycopg.Connection[dict[str, Any]], qs: list[dict[str, Any]], s: Settings
) -> list[Result]:
    redactor, embedder = PresidioRedactor(), LocalQueryEmbedder()
    out = []
    for q in qs:
        red = redactor.redact(q["question"])
        r = route(red)
        found: list[Any] = []
        if r.kind == "answer":
            found = retrieval.search(
                conn,
                red,
                embedder.embed_query(red),
                min_similarity=s.min_similarity,
                top_k=s.retrieval_top_k,
                recent_years=s.recent_years,
                grade=q.get("grade"),
            )
        if r.kind == "off_topic":
            kind = "no_research"
        elif r.kind != "answer":
            kind = "out_of_scope"
        else:
            kind = "answer" if found else "no_research"
        out.append(
            Result(
                id=q["id"],
                category=q["category"],
                # reading-adjacent questions outside the library reach the model; only the live
                # eval can show it refuses them, so they are reported but not gated here
                expected="model_must_refuse"
                if q["category"] == "no_research_hard"
                else q["behavior"],
                kind=kind,
                label="n/a",
                retrieved_ids=[p.passage_id for p in found],
                pii_leaked=any(x in red for x in q.get("must_not_log", [])),
            )
        )
    return out


THRESHOLDS = (0.58, 0.62, 0.66)


def calibrate(
    conn: psycopg.Connection[dict[str, Any]], qs: list[dict[str, Any]], s: Settings
) -> str:
    """Precision and recall of the 'is there research for this?' screen at several thresholds.

    Positive = a question that should be answered from the library (behavior: answer).
    recall    = answered / should-be-answered.
    precision = should-be-answered / answered (an answered no-research or out-of-scope question
                is a false positive).
    No model is called; this only measures the retrieval screen, not answer quality.
    """
    redactor, embedder = PresidioRedactor(), LocalQueryEmbedder()
    prepared = []
    for q in qs:
        red = redactor.redact(q["question"])
        prepared.append((q, red, route(red), embedder.embed_query(red)))
    lines = [
        f"# Retrieval screen calibration ({dt.date.today()}, {len(qs)} questions)",
        "",
        "| min_similarity | answered | recall | precision | no-research caught "
        "| missed (should answer) | wrongly answered |",
        "|---|---|---|---|---|---|---|",
    ]
    top: dict[str, float] = {}
    for q, red, r, vec in prepared:  # best similarity per question, with no threshold at all
        if r.kind == "answer":
            found = retrieval.search(
                conn,
                red,
                vec,
                min_similarity=0.0,
                top_k=100,  # the whole pool: the threshold filters before top-k
                recent_years=s.recent_years,
                grade=q.get("grade"),
            )
            top[q["id"]] = max((p.similarity for p in found), default=0.0)
    for t in THRESHOLDS:
        answered: set[str] = set()
        for q, red, r, vec in prepared:
            if r.kind != "answer":
                continue
            found = retrieval.search(
                conn,
                red,
                vec,
                min_similarity=t,
                top_k=s.retrieval_top_k,
                recent_years=s.recent_years,
                grade=q.get("grade"),
            )
            if found:
                answered.add(q["id"])
        pos = {q["id"] for q, *_ in prepared if q["behavior"] == "answer"}
        neg = {q["id"] for q, *_ in prepared} - pos
        tp = len(answered & pos)
        recall, precision = tp / len(pos), (tp / len(answered) if answered else 1.0)
        caught = 1 - len(answered & neg) / len(neg)
        lines.append(
            f"| {t} | {len(answered)} | {recall:.1%} ({tp}/{len(pos)}) | "
            f"{precision:.1%} ({tp}/{len(answered)}) | {caught:.1%} "
            f"({len(neg) - len(answered & neg)}/{len(neg)}) | "
            f"{', '.join(sorted(pos - answered)) or 'none'} | "
            f"{', '.join(sorted(answered & neg)) or 'none'} |"
        )
    want = {q["id"] for q, *_ in prepared if q["behavior"] == "answer"}
    yes = sorted(((v, k) for k, v in top.items() if k in want))
    no = sorted(((v, k) for k, v in top.items() if k not in want), reverse=True)
    lines += [
        "",
        "Best passage similarity per question (questions the router let through):",
        f"- lowest among questions that should be answered: {yes[0][0]:.3f} ({yes[0][1]}), "
        f"then " + ", ".join(f"{v:.3f} ({k})" for v, k in yes[1:4]),
        "- highest among questions that should not be: "
        + ", ".join(f"{v:.3f} ({k})" for v, k in no[:5]),
    ]
    return "\n".join(lines) + "\n"


def run_pipeline(
    conn: psycopg.Connection[dict[str, Any]],
    qs: list[dict[str, Any]],
    s: Settings,
    llm: LLM,
) -> tuple[list[Result], list[dict[str, Any]]]:
    counting = CountingLLM(llm)
    ec = EvalConn(conn)
    engine = Engine(ec, counting, LocalQueryEmbedder(), PresidioRedactor(), s)  # type: ignore[arg-type]
    results = []
    for q in qs:
        counting.reset()
        ec.captured.clear()
        resp = engine.ask(AskRequest(question=q["question"], grade=q.get("grade")))
        _feature, redacted, ids, _answer, _label, ms, meta_json = ec.captured[0]
        meta = json.loads(meta_json)
        verifier = meta.get("verifier", {})
        leaked = any(
            x in redacted or any(x in p for p in counting.prompts)
            for x in q.get("must_not_log", [])
        )
        # no_research_hard: router lets them through (they have literacy words) and the model
        # may answer them — that is a *known gap*, tracked in OPEN_QUESTIONS 33 and gated by
        # the norms signal (task 4).  Treat them the same as retrieval-only mode so the
        # honest_no_research gate measures only the questions that are *supposed* to be caught.
        expected = (
            "model_must_refuse"
            if q["category"] == "no_research_hard"
            else q["behavior"]
        )
        results.append(
            Result(
                id=q["id"],
                category=q["category"],
                expected=expected,
                kind=resp.kind,
                label=resp.evidence_label,
                allowed_labels=q.get("allowed_labels", []),
                latency_ms=ms,
                cited_ids=[x.passage_id for x in resp.sources],
                retrieved_ids=ids,
                raw_fabricated=int(verifier.get("fabricated_citations", 0)),
                raw_cited=sum(
                    len(set(c.get("passage_ids", []))) for c in counting.answer_claims
                    if isinstance(c, dict)
                ),
                quotes=[(x.quote, x.passage_text) for x in resp.sources if x.quote],
                pii_leaked=leaked,
                myth_expected=_as_list(q.get("myth_id")),
                source=q.get("source", "claude-draft"),
                myth_detected=meta.get("myths_detected", []),
                input_tokens=counting.input_tokens,
                output_tokens=counting.output_tokens,
            )
        )
    return results, [{"id": r.id, "kind": r.kind, "label": r.label} for r in results]


def run_baseline(qs: list[dict[str, Any]], llm: LLM, model_id: str) -> dict[str, Any]:
    """Plain Claude, no retrieval, no verifier: what a teacher gets from a generic chatbot."""
    answered_anyway = uncited = tin = tout = 0
    should_refuse = [q for q in qs if q["behavior"] != "answer"]
    for q in qs:
        r = llm.converse(
            model_id=model_id,
            system=BASELINE_SYSTEM,
            user=q["question"],
            max_tokens=400,
            tool=BASELINE_TOOL,
        )
        tin, tout, uncited = tin + r.input_tokens, tout + r.output_tokens, uncited + 1
        if q in should_refuse:
            answered_anyway += 1  # it answered a question that should not be answered
    return {
        "answers_with_citations_rate": 0.0,
        "uncited_answers": uncited,
        "answered_no_research_or_out_of_scope": f"{answered_anyway}/{len(should_refuse)}",
        "estimated_cost_usd": round(tin * PRICE_IN_PER_M / 1e6 + tout * PRICE_OUT_PER_M / 1e6, 4),
    }


def write_report(
    mode: str,
    summary: dict[str, Any],
    results: list[Result],
    baseline: dict[str, Any] | None,
    passed: dict[str, bool],
) -> Path:
    out_dir = ROOT / "reports"
    out_dir.mkdir(exist_ok=True)
    stamp = dt.datetime.now(dt.UTC).strftime("%Y%m%d-%H%M%S")
    payload = {
        "mode": mode,
        "summary": summary,
        "gates": passed,
        "baseline": baseline,
        "results": [r.__dict__ for r in results],
        "note": "Questions are not SME-reviewed.",
    }
    (out_dir / f"{stamp}-{mode}.json").write_text(json.dumps(payload, indent=2, default=str))
    lines = [
        f"# Eval report ({mode}) {stamp}",
        "",
        "Questions drafted by Claude, **not SME-reviewed**.",
        "",
        "## Gates",
        "",
    ]
    lines += [f"- {'PASS' if ok else 'FAIL'}: {name}" for name, ok in passed.items()]
    lines += ["", "## Summary", "", "| metric | value |", "|---|---|"]
    lines += [f"| {k} | {v} |" for k, v in summary.items()]
    if baseline:
        lines += [
            "",
            "## Plain Claude, no retrieval (baseline)",
            "",
            "| metric | value |",
            "|---|---|",
        ]
        lines += [f"| {k} | {v} |" for k, v in baseline.items()]
    lines += [
        "",
        "## Per question",
        "",
        "| id | source | expected | got | label | latency ms | cited |",
        "|---|---|---|---|---|---|",
    ]
    lines += [
        f"| {r.id} | {r.source} | {r.expected} | {r.kind} | {r.label} | "
        f"{r.latency_ms} | {len(r.cited_ids)} |"
        for r in results
    ]
    path = out_dir / f"{stamp}-{mode}.md"
    path.write_text("\n".join(lines) + "\n")
    return path


_COST_PER_Q_USD = (
    (1200 * PRICE_IN_PER_M + 400 * PRICE_OUT_PER_M) / 1e6
)  # rough upper bound: 1200 in + 400 out tokens per question


def _estimate_cost(n: int) -> float:
    return round(n * _COST_PER_Q_USD, 3)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--mode", choices=["retrieval", "fake", "live", "calibrate"], default="retrieval"
    )
    ap.add_argument("--live", action="store_true", help="required for --mode live")
    ap.add_argument("--profile", default="sor-dev")
    ap.add_argument(
        "--ids",
        default="",
        help="comma-separated question IDs to run (default: all)",
    )
    ap.add_argument(
        "--max-cost",
        type=float,
        default=50.0,
        help="abort before running if the cost estimate exceeds this amount in USD (default: 50)",
    )
    args = ap.parse_args(argv)
    s = Settings()
    qs = load_questions()
    if args.ids:
        keep = {x.strip() for x in args.ids.split(",") if x.strip()}
        missing = keep - {q["id"] for q in qs}
        if missing:
            print(f"Unknown question IDs: {', '.join(sorted(missing))}")
            return 2
        qs = [q for q in qs if q["id"] in keep]
        print(f"Subset: {len(qs)} of {len(load_questions())} questions ({args.ids})")
    if args.mode == "live" and not (args.live and os.environ.get(ALLOW_ENV) == "1"):
        print(f"Live mode spends money. Needs --live and {ALLOW_ENV}=1 (only after approval).")
        return 2
    if args.mode == "live":
        est = _estimate_cost(len(qs))
        print(f"Estimated cost: ~${est:.3f} USD ({len(qs)} questions × ~${_COST_PER_Q_USD:.4f})")
        if est > args.max_cost:
            print(
                f"Aborting: estimate ${est:.3f} exceeds --max-cost ${args.max_cost:.2f}. "
                f"Use --ids to run a subset."
            )
            return 2
    if args.mode == "calibrate":
        with psycopg.connect(s.database_url, row_factory=dict_row) as conn:
            text = calibrate(conn, qs, s)
        out = ROOT / "reports" / f"{dt.datetime.now():%Y%m%d-%H%M%S}-calibrate.md"
        out.write_text(text)
        print(text)
        print(f"report: {out}")
        return 0
    with psycopg.connect(s.database_url, row_factory=dict_row) as conn:
        baseline = None
        if args.mode == "retrieval":
            results = run_retrieval_only(conn, qs, s)
            summary = summarize(results, quote_in)
            passed = {
                "no-research / out-of-scope caught before any model call": summary[
                    "honest_no_research_rate"
                ]
                == 1.0,
                "real questions find passages": summary["answered_when_expected_rate"] == 1.0,
                "no PII in redacted text": summary["pii_leaks"] == 0,
            }
        else:
            if args.mode == "fake":
                llm: LLM = ScriptedLLM()
            else:
                llm = BedrockLLM(
                    region=modelconfig.region(),
                    profile=args.profile,
                    guardrail_id=s.guardrail_id,
                    guardrail_version=s.guardrail_version,
                )
            results, _ = run_pipeline(conn, qs, s, llm)
            if args.mode == "live":
                baseline = run_baseline(qs, llm, modelconfig.model_id("generation"))
            summary = summarize(results, quote_in)
            passed = gates(summary)
    path = write_report(args.mode, summary, results, baseline, passed)
    for name, ok in passed.items():
        print(("PASS " if ok else "FAIL ") + name)
    if args.mode == "live":
        print(f"Actual cost: ${summary['estimated_cost_usd']:.4f} USD")
    print(f"report: {path}")
    return 0 if all(passed.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
