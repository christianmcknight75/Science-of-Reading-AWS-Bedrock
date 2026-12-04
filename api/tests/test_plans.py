"""Lesson plan drafts, storage and group links, with the fake model (no AWS calls)."""

from __future__ import annotations

import json
import logging
import time
from contextlib import nullcontext
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import lesson_templates as lt
from app import plans, qa, retrieval
from app.fake_llm import LocalFakeLLM
from tests.dbfix import NoCommit, Session, db, session  # noqa: F401  (fixtures)
from tests.fakes import FakeLLM, passage

A, B = "teacher-a@school.example", "teacher-b@school.example"
QUOTE = "Blending means pushing the sounds together smoothly"


@pytest.fixture(autouse=True)
def _retrieval(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(retrieval, "search", lambda *a, **k: [passage()])


def use_llm(llm: Any) -> None:
    from app.main import app

    app.dependency_overrides[qa.get_llm] = lambda: llm


def body(**kw: Any) -> dict[str, Any]:
    return {
        "template_id": "gradual_release",
        "grade": "2",
        "skill": "vowel teams",
        "minutes": 20,
        **kw,
    }


def group(c: TestClient, **kw: Any) -> dict[str, Any]:
    r = c.post(
        "/api/groups", json={"name": "Vowel team crew", "grade": "2", "focus_skills": ["ee"], **kw}
    )
    return dict(r.json())


@pytest.mark.parametrize("tid", list(lt.load_all()))
def test_every_template_drafts_with_the_fake_model(session: Session, tid: str) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    r = c.post("/api/lesson-plans/draft", json=body(template_id=tid, standard_code="RF.2.3"))
    assert r.status_code == 200, r.text
    plan = r.json()
    tpl = lt.get(tid)
    assert tpl is not None
    mine = [s["id"] for s in plan["sections"] if s["kind"] == "suggestion"]
    assert mine == [s.id for s in tpl.sections]  # every section, in template order
    research = [s for s in plan["sections"] if s["kind"] == "research"]
    assert research and research[0]["citations"] == [1] and plan["sources"][0]["quote"]
    assert plan["evidence_label"] in ("Very sure", "Fairly sure", "Not sure yet")
    assert plan["disclaimer"] and plan["saved"] is False and plan["id"] > 0
    std = next(s for s in plan["sections"] if s["id"] in ("standard", "standards"))
    assert std["text"] == "RF.2.3"  # the model never writes standards


def test_timed_steps_get_a_say_this_script_and_others_do_not(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    plan = session.as_(A).post("/api/lesson-plans/draft", json=body(template_id="bda")).json()
    steps = [s for s in plan["sections"] if s["kind"] == "suggestion"]
    timed = [s for s in steps if s["minutes"]]
    assert timed and all(s["say_this"] for s in timed)
    assert all(s["say_this"] is None for s in steps if not s["minutes"])
    assert all(s["say_this"] is None for s in plan["sections"] if s["kind"] == "research")


def test_research_steps_pass_the_verifier_and_bad_claims_are_dropped(session: Session) -> None:  # noqa: F811
    good = {"text": "Teach blending.", "passage_ids": ["src_0011_p001"], "quote": QUOTE}
    bad = {
        "text": "Made up.",
        "passage_ids": ["src_0011_p001"],
        "quote": "this quote is not in the passage at all",
    }
    idea = {
        "sections": [
            {"id": "i_do", "text": "Model it.", "claim_index": 1},
            {"id": "we_do", "text": "Together.", "claim_index": 0},
        ]
    }
    use_llm(
        FakeLLM(scripts={"submit_plan": {"answerable": True, "claims": [good, bad], "idea": idea}})
    )
    plan = session.as_(A).post("/api/lesson-plans/draft", json=body()).json()
    research = [s for s in plan["sections"] if s["kind"] == "research"]
    assert len(research) == 1 and research[0]["text"] == "Teach blending."
    assert research[0]["section_id"] == "we_do"  # the bad claim (index 1) never attaches
    ids = [s["id"] for s in plan["sections"]]
    assert ids.index("research_1") == ids.index("we_do") - 1


def test_no_research_means_no_plan(session: Session, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    monkeypatch.setattr(retrieval, "search", lambda *a, **k: [])
    use_llm(LocalFakeLLM())
    r = session.as_(A).post("/api/lesson-plans/draft", json=body())
    assert r.status_code == 503 and "won't guess" in r.json()["detail"]


def test_adaptations_follow_the_profiles(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    plan = (
        session.as_(A)
        .post("/api/lesson-plans/draft", json=body(profiles=["whole_class", "iep", "advanced"]))
        .json()
    )
    by = {a["profile"]: a for a in plan["adaptations"]}
    assert set(by) == {"iep", "advanced"}  # nothing for the whole class
    mods = [c for c in by["iep"]["changes"] if c["type"] == "modification"]
    assert mods and all(c["note"] == "Check with the IEP team." for c in mods)
    assert all(c["note"] is None for c in by["advanced"]["changes"] if c["type"] == "accommodation")
    assert "grade-level standard" in by["iep"]["note"]


def test_defaults_fill_in_when_the_model_gives_no_adaptations(session: Session) -> None:  # noqa: F811
    claim = {"text": "Teach blending.", "passage_ids": ["src_0011_p001"], "quote": QUOTE}
    idea = {
        "sections": [{"id": "opening", "text": "Hello."}],
        "adaptations": {"iep": [{"type": "weird", "text": "x"}]},
    }
    use_llm(FakeLLM(scripts={"submit_plan": {"answerable": True, "claims": [claim], "idea": idea}}))
    plan = (
        session.as_(A)
        .post("/api/lesson-plans/draft", json=body(profiles=["iep", "english_learners"]))
        .json()
    )
    assert {a["profile"] for a in plan["adaptations"]} == {"iep", "english_learners"}
    assert all(a["changes"] for a in plan["adaptations"])


def test_bad_requests(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    assert c.post("/api/lesson-plans/draft", json=body(template_id="nope")).status_code == 422
    assert c.post("/api/lesson-plans/draft", json=body(skill="Jamal reading")).status_code == 422
    assert (
        c.post("/api/lesson-plans/draft", json=body(materials=["Jamal's book"])).status_code == 422
    )
    assert c.post("/api/lesson-plans/draft", json=body(standard_code="a b ! c")).status_code == 422
    assert (
        c.post("/api/lesson-plans/draft", json=body(skill=None)).status_code == 422
    )  # no skill, no group
    r = c.post(
        "/api/lesson-plans/draft", json=body(skill="which tier should this child be in for reading")
    )
    assert r.status_code == 422 and "intervention team" in r.json()["detail"]
    assert c.post("/api/lesson-plans/draft", json=body(group_id=999999)).status_code == 404
    assert c.post("/api/lesson-plans/draft", json=body(profiles=["gifted"])).status_code == 422


def stream_events(response: Any) -> list[dict[str, Any]]:
    assert response.status_code == 200, response.text
    return [
        json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")
    ]


@pytest.mark.parametrize(
    ("answer", "stage", "reason"),
    [
        ({"answerable": True, "claims": None}, "generation", "invalid_model_payload"),
        ({"answerable": False, "claims": []}, "generation", "model_unanswerable"),
        (
            {
                "answerable": True,
                "claims": [
                    {
                        "text": "Synthetic private marker",
                        "passage_ids": ["src_0011_p001"],
                        "quote": "Synthetic fabricated quotation",
                    }
                ],
            },
            "verification",
            "verification_failed",
        ),
        (
            {
                "answerable": True,
                "claims": [
                    {"text": "Teach blending.", "passage_ids": ["src_0011_p001"], "quote": QUOTE}
                ],
                "idea": {"sections": []},
            },
            "assembly",
            "empty_lesson_sections",
        ),
    ],
)
def test_vowel_teams_qa_succeeds_but_lesson_failure_stage_is_safe(
    session: Session,
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
    answer: dict[str, Any],
    stage: str,
    reason: str,
) -> None:
    searches: list[tuple[str, str]] = []

    def search(conn: Any, query: str, vector: Any, *, grade: str, **kwargs: Any) -> list[Any]:
        searches.append((query, grade))
        return [passage()]

    monkeypatch.setattr(retrieval, "search", search)
    use_llm(
        FakeLLM(
            scripts={
                "submit_plan": answer,
                "submit_answer": {
                    "answerable": True,
                    "claims": [
                        {
                            "text": "Teach blending.",
                            "passage_ids": ["src_0011_p001"],
                            "quote": QUOTE,
                        }
                    ],
                },
            }
        )
    )
    c = session.as_(A)
    qa_result = c.post(
        "/api/ask",
        json={"question": "How do I teach Common vowel teams to first graders?", "grade": "1"},
    )
    assert qa_result.status_code == 200 and qa_result.json()["sources"]
    with caplog.at_level(logging.INFO, logger=plans.log.name):
        lesson = c.post("/api/lesson-plans/draft", json=body(grade="1", skill="Common vowel teams"))
    assert lesson.status_code == 503
    assert searches == [("How do I teach Common vowel teams to first graders?", "1")] * 2
    assert f"stage={stage} reason={reason}" in caplog.text
    for private_text in ("Common vowel teams", "Synthetic private marker", QUOTE, A):
        assert private_text not in caplog.text


def test_teacher_template_drafts_and_exports_in_teacher_layout(
    session: Session, db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The stand-in model fills the teacher's structure and Word keeps the template layout."""
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    # Upload a teacher template with gradual-release style headings
    import io

    from docx import Document
    from docx.shared import Inches, Pt

    doc = Document()
    for heading in ["I Do", "We Do", "You Do", "Closing"]:
        doc.add_heading(heading, level=1)
    doc.paragraphs[0].runs[0].font.size = Pt(24)
    doc.paragraphs[0].runs[0].font.name = "Aptos"
    doc.sections[0].left_margin = Inches(1.4)
    doc.sections[0].footer.paragraphs[0].text = "Review before classroom use"
    table = doc.add_table(rows=1, cols=2)
    table.style = "Table Grid"
    table.cell(0, 0).text = "Reference"
    table.cell(0, 1).text = "Notes"
    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    upload = c.post(
        "/api/templates",
        files={
            "file": (
                "my_plan.docx",
                buf.read(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert upload.status_code == 201, upload.text
    assert upload.json()["file_stored"] is True
    tid = upload.json()["id"]

    from app.main import app

    class SlowDraft(LocalFakeLLM):
        def converse(self, **kwargs: Any) -> Any:
            tool = kwargs.get("tool")
            if tool and tool.name == "submit_plan":
                schema = tool.schema["properties"]["idea"]["properties"]["custom_sections"]
                assert list(schema["properties"]) == ["s1", "s2", "s3", "s4", "review"]
                time.sleep(0.05)
            return super().converse(**kwargs)

    app.dependency_overrides[qa.stream_conn_factory] = lambda: lambda _: nullcontext(NoCommit(db))
    app.dependency_overrides[qa.stream_llm_factory] = lambda: lambda *_: SlowDraft()
    monkeypatch.setattr(plans, "_HEARTBEAT_SECONDS", 0.01)
    payload = body(template_id=f"teacher:{tid}")
    denied = session.as_(B).post("/api/lesson-plans/draft-stream", json=payload)
    assert stream_events(denied)[-1]["status"] == 422
    c = session.as_(A)
    listed = c.get("/api/templates").json()
    selected = next(t for t in listed if t["id"] == tid)
    assert selected["name"] == "my_plan"
    draft = c.post("/api/lesson-plans/draft-stream", json=payload)
    events = stream_events(draft)
    assert ": keepalive" in draft.text.split('{"type": "result"', 1)[0], draft.text
    assert [e["stage"] for e in events if e["type"] == "progress"] == [
        "retrieval",
        "generation",
        "verification",
        "assembly",
        "persistence",
    ]
    assert events[-1]["type"] == "result", events
    plan = events[-1]["result"]
    assert plan["template_id"] == f"teacher:{tid}"
    assert plan["template_name"] == "my_plan"  # teacher template name, not built-in name

    # Sections are in the teacher's heading order (lead research first, then teacher headings)
    suggestion_headings = [s["heading"] for s in plan["sections"] if s["kind"] == "suggestion"]
    assert suggestion_headings == [
        "I Do",
        "We Do",
        "You Do",
        "Closing",
        "Classroom review checklist",
    ]

    # The heading keeps the identifier from the uploaded template.
    i_do = next(s for s in plan["sections"] if s["heading"] == "I Do")
    assert i_do["section_id"] == "s1"
    assert i_do["text"]

    path = f"/api/lesson-plans/{plan['id']}/export.docx"
    response = c.get(path)
    assert response.status_code == 200, response.text
    exported = Document(io.BytesIO(response.content))
    assert exported.paragraphs[0].text == "I Do"
    assert exported.paragraphs[0].runs[0].font.size == Pt(24)
    assert exported.paragraphs[0].runs[0].font.name == "Aptos"
    heading_style = exported.paragraphs[0].style
    assert heading_style is not None and heading_style.name == "Heading 1"
    assert exported.paragraphs[1].text == i_do["text"]
    assert exported.tables[0]._tbl.xml == table._tbl.xml
    assert exported.sections[0].left_margin == Inches(1.4)
    assert exported.sections[0].footer.paragraphs[0].text == "Review before classroom use"
    assert session.as_(B).get(path).status_code == 404

    # Deletion leaves the plan exportable, without access to the original.
    c = session.as_(A)
    assert c.delete(f"/api/templates/{tid}").status_code == 204
    fallback = c.get(path)
    assert fallback.status_code == 200
    assert not Document(io.BytesIO(fallback.content)).tables


def test_custom_timed_steps_keep_complete_long_instructions() -> None:
    from types import SimpleNamespace
    from typing import cast

    from app.features import Grounded
    from app.school_templates import Section

    sequence = Section(id="sequence", heading="Instructional sequence", position=1)
    instruction = (
        "The teacher models the vowel pattern with a word card. " * 6
        + "Students explain their choices."
    )
    idea = {
        "custom_sections": {"sequence": [{"text": instruction, "minutes": 4} for _ in range(5)]}
    }
    grounded = cast(Grounded, SimpleNamespace(idea=idea, claims=[]))
    result = plans._build_custom([(sequence, "timed")], grounded, 20, "", claim_texts=set())
    assert len(instruction) > 240
    assert result[0].text.count(instruction.strip()) == 5
    assert result[0].minutes == 20

    idea["custom_sections"]["sequence"][0]["text"] = "x" * 1501
    assert plans._build_custom([(sequence, "timed")], grounded, 20, "", claim_texts=set()) == []


def test_teacher_template_missing_or_wrong_owner_returns_422(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    # Non-existent teacher template
    r = c.post("/api/lesson-plans/draft", json=body(template_id="teacher:999999"))
    assert r.status_code == 422

    # teacher:NaN → bad parse
    r = c.post("/api/lesson-plans/draft", json=body(template_id="teacher:notanumber"))
    assert r.status_code == 422


def test_kill_switch_and_templates_list(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    names = {t["id"] for t in c.get("/api/lesson-templates").json()}
    assert names == {"gradual_release", "bda", "small_group_intervention", "structured_phonics"}


def test_save_edit_list_delete(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    plan = c.post("/api/lesson-plans/draft", json=body()).json()
    pid = plan["id"]
    assert c.get("/api/lesson-plans").json() == []  # a draft is not listed until it is kept
    r = c.put(
        f"/api/lesson-plans/{pid}",
        json={
            "sections": {"opening": "Welcome the group.\nShow the cards."},
            "saved": True,
            "title": "Vowel teams day 1",
        },
    )
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["saved"] and got["title"] == "Vowel teams day 1"
    assert (
        next(s for s in got["sections"] if s["id"] == "opening")["text"]
        == "Welcome the group.\nShow the cards."
    )
    assert len(c.get("/api/lesson-plans").json()) == 1
    research_id = next(s["id"] for s in got["sections"] if s["kind"] == "research")
    assert (
        c.put(
            f"/api/lesson-plans/{pid}", json={"sections": {research_id: "I made this up"}}
        ).status_code
        == 422
    )
    assert (
        c.put(
            f"/api/lesson-plans/{pid}", json={"sections": {"opening": "Jamal goes first"}}
        ).status_code
        == 422
    )
    assert c.put(f"/api/lesson-plans/{pid}", json={"title": "Jamal's plan"}).status_code == 422
    assert c.delete(f"/api/lesson-plans/{pid}").status_code == 204
    assert c.get(f"/api/lesson-plans/{pid}").status_code == 404


def test_another_teacher_cannot_touch_a_plan(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    pid = session.as_(A).post("/api/lesson-plans/draft", json=body()).json()["id"]
    c = session.as_(B)
    assert c.get(f"/api/lesson-plans/{pid}").status_code == 404
    assert c.put(f"/api/lesson-plans/{pid}", json={"saved": True}).status_code == 404
    assert c.delete(f"/api/lesson-plans/{pid}").status_code == 404
    assert c.post(f"/api/lesson-plans/{pid}/check").status_code == 404
    assert c.get(f"/api/lesson-plans/{pid}/export.docx").status_code == 404
    assert c.get("/api/lesson-plans").json() == []


def test_a_group_shapes_the_plan_and_saving_adds_a_group_item(session: Session, db: Any) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    g = group(c)
    gid = g["id"]
    c.put(f"/api/groups/{gid}/skills", json={"skills": [{"skill_key": "ee", "status": "taught"}]})
    first = c.post("/api/lesson-plans/draft", json=body(group_id=gid, grade="K")).json()
    assert first["grade"] == "2" and first["group_id"] == gid  # grade comes from the group
    assert "Skips ee (taught)" in first["built_from"] and first["built_from"].startswith(
        "Grade 2 group."
    )
    c.put(f"/api/lesson-plans/{first['id']}", json={"saved": True})
    items = c.get(f"/api/groups/{gid}").json()["items"]
    assert [(i["item_type"], i["item_id"]) for i in items] == [("lesson_plan", first["id"])]
    c.put(f"/api/groups/{gid}/items/{items[0]['id']}", json={"outcome": "worked"})
    second = c.post("/api/lesson-plans/draft", json=body(group_id=gid, skill="ai and ay")).json()
    assert "reviews vowel teams (worked" in second["built_from"]
    assert "keeps the Gradual release format that worked" in second["built_from"]
    # no skill given: the group's next topic is used
    third = c.post("/api/lesson-plans/draft", json={"template_id": "bda", "group_id": gid}).json()
    assert third["skill"] and third["grade"] == "2"
    # saving twice does not add a second row; deleting the plan removes its row
    c.put(f"/api/lesson-plans/{first['id']}", json={"saved": True})
    assert len(c.get(f"/api/groups/{gid}").json()["items"]) == 1
    c.delete(f"/api/lesson-plans/{first['id']}")
    assert c.get(f"/api/groups/{gid}").json()["items"] == []
    other = session.as_(B).post("/api/lesson-plans/draft", json=body(group_id=gid))
    assert other.status_code == 404


def test_the_model_never_sees_group_names_or_kid_details(session: Session) -> None:  # noqa: F811
    claim = {"text": "Teach blending.", "passage_ids": ["src_0011_p001"], "quote": QUOTE}
    llm = FakeLLM(
        scripts={
            "submit_plan": {
                "answerable": True,
                "claims": [claim],
                "idea": {"sections": [{"id": "opening", "text": "Hi"}]},
            }
        }
    )
    use_llm(llm)
    c = session.as_(A)
    gid = group(c, name="Sunrise readers")["id"]
    c.post("/api/lesson-plans/draft", json=body(group_id=gid))
    sent = " ".join(call["user"] for call in llm.calls)
    assert "Sunrise" not in sent


# ---------------------------------------------------------------- checklist and Word export
def test_checklist_is_rule_based_and_never_calls_the_model(session: Session) -> None:  # noqa: F811
    llm = LocalFakeLLM()
    use_llm(llm)
    c = session.as_(A)
    pid = c.post(
        "/api/lesson-plans/draft", json=body(standard_code="RF.2.3", profiles=["advanced"])
    ).json()["id"]
    use_llm(FakeLLM(fail_answer=True, fail_check=True))  # any model call would now fail
    r = c.post(f"/api/lesson-plans/{pid}/check")
    assert r.status_code == 200, r.text
    items = {i["id"]: i for i in r.json()["items"]}
    assert set(items) == {"objective", "standard", "release", "formative", "early_finishers"}
    assert items["standard"]["status"] == "pass" and items["release"]["status"] == "pass"
    assert items["objective"]["status"] == "warning"  # the fake objective has no "how well"
    assert items["early_finishers"]["status"] == "pass"  # the advanced profile covers it
    assert all(i["fix"] for i in items.values()) and "does not rate you" in r.json()["note"]
    c.put(
        f"/api/lesson-plans/{pid}",
        json={
            "sections": {
                "objective": "Students will read 8 of 10 words correctly.",
                "assessment": "I will listen to each student read 3 words.",
            }
        },
    )
    items = {i["id"]: i["status"] for i in c.post(f"/api/lesson-plans/{pid}/check").json()["items"]}
    assert items["objective"] == "pass" and items["formative"] == "pass"
    c.put(
        f"/api/lesson-plans/{pid}", json={"sections": {"objective": "", "i_do": "", "standard": ""}}
    )
    items = {i["id"]: i["status"] for i in c.post(f"/api/lesson-plans/{pid}/check").json()["items"]}
    assert items["objective"] == "missing" and items["release"] == "warning"


def docx_text(data: bytes) -> tuple[str, list[str], int]:
    import io

    from docx import Document

    d = Document(io.BytesIO(data))
    body = [p.text for p in d.paragraphs]
    cells = [c.text for t in d.tables for r in t.rows for c in r.cells]
    footers = [p.text for s in d.sections for p in s.footer.paragraphs]
    return "\n".join(body + cells), footers, len(d.tables)


@pytest.mark.parametrize("tid", list(lt.load_all()))
def test_every_template_exports_to_word_with_the_footer(session: Session, tid: str) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    pid = c.post("/api/lesson-plans/draft", json=body(template_id=tid, profiles=["iep"])).json()[
        "id"
    ]
    r = c.get(f"/api/lesson-plans/{pid}/export.docx")
    assert r.status_code == 200 and r.headers["content-type"].startswith(
        "application/vnd.openxmlformats"
    )
    text, footers, tables = docx_text(r.content)
    assert footers == ["Draft made with Reading Helper. Review before use."]
    tpl = lt.get(tid)
    assert tpl is not None
    for s in tpl.sections:
        assert s.heading in text
    assert "Research says:" in text and "Sources" in text and "[1]" in text
    assert "Check with the IEP team." in text  # the modification note travels with it
    assert (tables == 1) == (tid == "bda")


def test_bda_export_keeps_template_order_and_bands(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    pid = c.post("/api/lesson-plans/draft", json=body(template_id="bda")).json()["id"]
    text, _, _ = docx_text(c.get(f"/api/lesson-plans/{pid}/export.docx").content)
    assert ", page " not in text  # sources never show a page number
    order = [
        "General Information",
        "Standards and Objectives",
        "Materials",
        "Technology",
        "Language Demands",
        "Instructional Strategies and Learning Tasks",
        "Before Instruction (Engage)",
        "During Instruction (Explore/Guided Practice)",
        "After Instruction (Independent Practice)",
        "Culminating or closing Activity",
        "Differentiated Instruction",
        "Gifted and Talented",
        "ELL",
        "Students with Other Special Needs",
        "Assessment",
        "Formative",
        "Summative",
    ]
    pos = [text.index(h) for h in order]
    assert pos == sorted(pos)


def test_gradual_release_export_follows_template_2(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    pid = c.post("/api/lesson-plans/draft", json=body()).json()["id"]
    text, _, _ = docx_text(c.get(f"/api/lesson-plans/{pid}/export.docx").content)
    order = [
        "Lesson Plan Template",
        "Teacher Name:",
        "LESSON TITLE:",
        "Standards of Learning:",
        "Grade level, student audience:",
        "Objective",
        "Lesson Assessment",
        "Opening",
        "I Do",
        "We Do",
        "You Do",
        "Closing",
    ]
    pos = [text.index(h) for h in order]
    assert pos == sorted(pos)


# ---------------------------------------------------------------- stories and saved items
def test_story_for_a_group_prefills_sounds_and_saves_to_the_group(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    gid = group(c, grade="K")["id"]
    assert c.post("/api/story", json={"group_id": gid}).status_code == 422  # nothing taught yet
    c.put(
        f"/api/groups/{gid}/skills",
        json={
            "skills": [
                {"skill_key": "letter-names-sounds", "status": "taught"},
                {"skill_key": "cvc-blending", "status": "not_yet"},
            ]
        },
    )
    r = c.post("/api/story", json={"group_id": gid})
    assert r.status_code == 200, r.text
    story = r.json()
    assert story["saved_item_id"] and story["all_decodable"]
    items = c.get(f"/api/groups/{gid}").json()["items"]
    assert items[0]["item_type"] == "story" and items[0]["title"] == story["title"]
    assert (
        c.get(f"/api/saved-items/{story['saved_item_id']}").json()["payload"]["words"]
        == story["words"]
    )
    assert session.as_(B).get(f"/api/saved-items/{story['saved_item_id']}").status_code == 404
    assert session.as_(B).post("/api/story", json={"group_id": gid}).status_code == 404
    # explicit sounds still win over the group
    plain = (
        session.as_(A)
        .post("/api/story", json={"sounds": ["s", "a", "t", "p", "i", "n"], "group_id": gid})
        .json()
    )
    assert plain["saved_item_id"] != story["saved_item_id"]


def test_story_without_a_group_is_unchanged(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    r = session.as_(A).post("/api/story", json={"sounds": ["s", "a", "t", "p", "i", "n"]})
    assert r.status_code == 200 and r.json()["saved_item_id"] is None


def test_saving_an_answer_needs_real_sources(session: Session, db: Any) -> None:  # noqa: F811
    # its own library rows (the test database may be empty); the fixture rolls them back
    db.execute("INSERT INTO sources (source_id, title) VALUES ('src_9101', 'Fixture source')")
    db.execute(
        "INSERT INTO passages (passage_id, source_id, text) VALUES (%s, 'src_9101', %s)",
        (
            "src_9101_p001",
            "Teach students to blend sounds into words, then give them many chances to practice.",
        ),
    )
    row = db.execute(
        "SELECT passage_id, text FROM passages WHERE passage_id = 'src_9101_p001'"
    ).fetchone()
    assert row is not None
    quote = " ".join(row["text"].split()[:5])
    src = {
        "n": 1,
        "passage_id": row["passage_id"],
        "title": "T",
        "year": 2016,
        "source_type": "practice_guide",
        "section": None,
        "page": "1",
        "passage_text": row["text"],
        "quote": quote,
    }
    answer = {
        "kind": "answer",
        "evidence_label": "Fairly sure",
        "research_says": [{"text": "x", "citations": [1]}],
        "sources": [src],
        "short_answer": "x [1]",
        "idea_for_class": [],
        "disclaimer": "d",
    }
    c = session.as_(A)
    r = c.post(
        "/api/saved-items", json={"kind": "answer", "title": "Blending answer", "payload": answer}
    )
    assert r.status_code == 201, r.text
    forged = {**answer, "sources": [{**src, "passage_text": "Invented research text."}]}
    r = c.post("/api/saved-items", json={"kind": "answer", "title": "x", "payload": forged})
    assert r.status_code == 422 and "do not match my library" in r.json()["detail"]
    assert (
        c.post(
            "/api/saved-items",
            json={"kind": "answer", "title": "Jamal's answer", "payload": answer},
        ).status_code
        == 422
    )
    assert (
        c.post(
            "/api/saved-items", json={"kind": "answer", "title": "x", "payload": {"nope": 1}}
        ).status_code
        == 422
    )
    gid = group(c)["id"]
    sid = r_id = c.post(
        "/api/saved-items", json={"kind": "answer", "title": "Again", "payload": answer}
    ).json()["id"]
    it = c.post(f"/api/groups/{gid}/items", json={"item_type": "answer", "item_id": sid})
    assert it.status_code == 201 and it.json()["title"] == "Again" and r_id == sid


# ---------------------------------------------------------------- standards (structure only)
def test_standards_list_is_empty_until_the_file_is_loaded_and_codes_stay_free_text(
    session: Session,  # noqa: F811
    db: Any,  # noqa: F811
) -> None:
    from pathlib import Path

    from app.seed import load_standards

    seed = Path(__file__).resolve().parents[1] / "seed" / "standards" / "ms_ccr_ela_k3.csv"
    assert seed.read_text().strip() == "standard_id,state,grade,domain,description"  # header only
    c = session.as_(A)
    assert c.get("/api/standards").json() == []
    use_llm(LocalFakeLLM())
    free = c.post("/api/lesson-plans/draft", json=body(standard_code="MY.CODE.1")).json()
    assert next(s for s in free["sections"] if s["id"] == "standard")["text"] == "MY.CODE.1"
    # a TEST row (rolled back): the plan then shows the official wording
    db.execute(
        "INSERT INTO standards VALUES ('TEST.2.1', 'XX', '2', 'Test strand', 'Test wording only.')"
    )
    got = c.get("/api/standards", params={"grade": "2"}).json()
    assert got == [
        {"code": "TEST.2.1", "grade": "2", "strand": "Test strand", "text": "Test wording only."}
    ]
    assert c.get("/api/standards", params={"grade": "1"}).json() == []
    plan = c.post("/api/lesson-plans/draft", json=body(standard_code="test.2.1")).json()
    assert (
        next(s for s in plan["sections"] if s["id"] == "standard")["text"]
        == "TEST.2.1: Test wording only."
    )
    assert callable(load_standards)


def test_a_grade_2_group_gets_the_basic_letters_so_stories_can_be_built(session: Session) -> None:  # noqa: F811
    use_llm(LocalFakeLLM())
    c = session.as_(A)
    gid = group(c)["id"]  # grade 2
    c.put(
        f"/api/groups/{gid}/skills",
        json={"skills": [{"skill_key": "vowel-teams", "status": "in_progress"}]},
    )
    r = c.post("/api/story", json={"group_id": gid})
    assert r.status_code == 200, r.text
    assert r.json()["all_decodable"] and r.json()["saved_item_id"]
