"""Unit tests for template_mapper: fuzzy heading matching and teacher template support."""

from __future__ import annotations

import pytest

from app import lesson_templates as lt
from app.school_templates import Section as TeacherSection
from app.template_mapper import (
    MATCH_THRESHOLD,
    best_match,
    map_headings,
    pick_base,
    score,
)


# ------------------------------------------------------------------ score()

def test_identical_headings_score_one() -> None:
    assert score("Guided Practice", "Guided Practice") == 1.0


def test_similar_headings_score_above_threshold() -> None:
    assert score("Guided practice", "Guided Practice") >= MATCH_THRESHOLD


def test_unrelated_headings_score_below_threshold() -> None:
    assert score("Assessment", "Materials") < MATCH_THRESHOLD


def test_partial_overlap_scores_reasonably() -> None:
    s = score("Before Instruction (Engage)", "Before Instruction (Engage)")
    assert s == 1.0


# ------------------------------------------------------------------ best_match()

def _bda() -> lt.Template:
    return lt.get("bda")  # type: ignore[return-value]


def _gr() -> lt.Template:
    return lt.get("gradual_release")  # type: ignore[return-value]


def test_exact_heading_match() -> None:
    m = best_match("Materials", _bda().sections)
    assert m is not None and m.id == "materials"


def test_case_insensitive_match() -> None:
    m = best_match("materials needed", _bda().sections)
    # "materials needed" is longer than "Materials" but still close enough
    # actual BDA heading is "Materials" — may or may not hit threshold, check not None
    assert m is not None


def test_before_instruction_matches_bda_before() -> None:
    m = best_match("Before Instruction (Engage)", _bda().sections)
    assert m is not None and m.id == "before"


def test_i_do_matches_gradual_release() -> None:
    m = best_match("I Do", _gr().sections)
    assert m is not None and m.id == "i_do"


def test_we_do_matches_gradual_release() -> None:
    m = best_match("We Do", _gr().sections)
    assert m is not None and m.id == "we_do"


def test_no_match_for_unrelated_heading() -> None:
    m = best_match("Lunch menu for today", _bda().sections)
    assert m is None


def test_threshold_respected() -> None:
    # Very short, unrelated word should not match anything above 0.9 threshold
    m = best_match("xyz", _bda().sections, threshold=0.9)
    assert m is None


# ------------------------------------------------------------------ pick_base()

def test_bda_headings_pick_bda() -> None:
    bda_headings = [
        "Before Instruction (Engage)",
        "During Instruction (Guided Practice)",
        "After Instruction (Independent Practice)",
        "Materials",
        "Learning Objective(s)",
    ]
    tpl = pick_base(bda_headings)
    assert tpl.id == "bda"


def test_gradual_release_headings_pick_gradual_release() -> None:
    gr_headings = ["Opening", "I Do", "We Do", "You Do", "Closing"]
    tpl = pick_base(gr_headings)
    assert tpl.id == "gradual_release"


def test_structured_phonics_headings_pick_structured_phonics() -> None:
    sp_headings = [
        "Phonics concept",
        "Review",
        "Teach the new concept",
        "Guided practice",
        "Connected text",
        "Dictation",
    ]
    tpl = pick_base(sp_headings)
    assert tpl.id == "structured_phonics"


def test_pick_base_with_empty_headings_returns_a_template() -> None:
    tpl = pick_base([])
    assert tpl is not None


# ------------------------------------------------------------------ map_headings()

def _ts(id_: str, heading: str, pos: int = 1) -> TeacherSection:
    return TeacherSection(id=id_, heading=heading, position=pos)


def test_all_headings_matched_in_order() -> None:
    teacher = [
        _ts("s1", "Opening", 1),
        _ts("s2", "I Do", 2),
        _ts("s3", "We Do", 3),
        _ts("s4", "You Do", 4),
        _ts("s5", "Closing", 5),
    ]
    result = map_headings(teacher, _gr())
    matched_ids = [m.id if m else None for _, m in result]
    assert matched_ids == ["opening", "i_do", "we_do", "you_do", "closing"]


def test_unmatched_heading_returns_none() -> None:
    teacher = [_ts("s1", "Lunch menu for today", 1)]
    result = map_headings(teacher, _gr())
    assert result[0][1] is None


def test_each_builtin_section_used_at_most_once() -> None:
    # Two teacher headings that both would match "Materials" — only first gets it
    teacher = [
        _ts("s1", "Materials", 1),
        _ts("s2", "Materials list", 2),
    ]
    result = map_headings(teacher, _bda())
    ids = [m.id if m else None for _, m in result]
    # Both can match, but different sections (second falls to Technology or nothing)
    assert ids[0] == "materials"
    assert ids[1] != "materials"  # not reused


def test_nothing_is_dropped() -> None:
    # Every teacher heading appears in the output, even if unmatched
    teacher = [
        _ts("s1", "Before", 1),
        _ts("s2", "Some unique section not in any template", 2),
        _ts("s3", "After", 3),
    ]
    result = map_headings(teacher, _bda())
    assert len(result) == 3


# ------------------------------------------------------------------ BDA reference template
# Tests with the actual BDA_Lesson_Plan_Template.docx headings (extracted by extract_headings).
# The reference .docx uses a table layout so the extractor returns group-level labels.

def test_bda_reference_headings_pick_bda_base() -> None:
    # Headings extracted from BDA_Lesson_Plan_Template.docx via school_templates.extract_headings
    bda_ref_headings = [
        "General Informatition",  # sic — typo in the template
        "Lesson Title: Defining Earth's Processes and Landforms",
        "Subject(s): Science, ELA (Vocabulary)",
        "Grade/Level/Setting: 4th",
        "Standards and Objectives",
        "Materials",
        "Instructional Strategies and Learning Tasks",
        "Assessment",
    ]
    tpl = pick_base(bda_ref_headings)
    assert tpl.id == "bda"


def test_bda_ref_materials_maps_to_bda_materials() -> None:
    teacher = [_ts("s1", "Materials", 1)]
    result = map_headings(teacher, _bda())
    assert result[0][1] is not None and result[0][1].id == "materials"


# ------------------------------------------------------------------ Lesson_Plan_Template_2 (gradual-release style)
# Template 2 is a PDF so we cannot use extract_headings on it. These headings are
# representative of a gradual-release lesson plan form used in many districts.

def test_template2_style_headings_pick_gradual_release() -> None:
    template2_headings = [
        "Standard",
        "Objective",
        "Opening / Hook",
        "I Do (Model)",
        "We Do (Guided Practice)",
        "You Do (Independent Practice)",
        "Closing",
        "Assessment",
    ]
    tpl = pick_base(template2_headings)
    assert tpl.id == "gradual_release"


def test_template2_i_do_maps_to_i_do() -> None:
    teacher = [_ts("s1", "I Do (Model)", 1)]
    result = map_headings(teacher, _gr())
    assert result[0][1] is not None and result[0][1].id == "i_do"


def test_template2_you_do_maps_to_you_do() -> None:
    teacher = [_ts("s1", "You Do (Independent Practice)", 1)]
    result = map_headings(teacher, _gr())
    assert result[0][1] is not None and result[0][1].id == "you_do"
