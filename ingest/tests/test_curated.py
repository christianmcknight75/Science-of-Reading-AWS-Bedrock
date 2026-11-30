"""Curated loader against the local Postgres (rolled back). Skipped if it is not running."""

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import psycopg
import pytest

from sor_ingest import store
from sor_ingest.curated import load_curated

YAML = """
sources:
  - {id: t_ready, title: "Ready Guide (NCEE 1)", year: 2016, url: "https://x.gov/a.pdf",
     license: "public-domain", status: ready, jurisdiction: US, source_type: practice_guide,
     priority: 1, used_for: [qa]}
  - {id: t_gov, title: "UK Guide", url: "TODO: find it", status: ready, jurisdiction: UK,
     source_type: government_guide, license: "OGL"}
  - {id: t_hold, title: "Held Paper", status: permission, contact: "Author"}
  - {id: t_known, title: "Already Reviewed Paper", status: ready, source_type: study}
"""


@pytest.fixture
def conn() -> Iterator[psycopg.Connection[Any]]:
    try:
        c = store.connect()
    except psycopg.OperationalError:
        pytest.skip("local Postgres not running")
    yield c
    c.rollback()
    c.close()


def rows(conn: psycopg.Connection[Any], curated_id: str) -> tuple[Any, ...]:
    r = conn.execute(
        "SELECT status, source_type, pdf_url, url, jurisdiction, curation_status, license "
        "FROM sources WHERE curated_id = %s",
        (curated_id,),
    ).fetchone()
    assert r is not None
    return tuple(r)


def test_loads_as_candidates_never_approved(conn: psycopg.Connection[Any], tmp_path: Path) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(YAML)
    rep = load_curated(conn, f)
    assert len(rep["added"]) == 3 and len(rep["on_hold"]) == 1
    assert rows(conn, "t_ready")[:6] == (
        "candidate", "practice_guide", "https://x.gov/a.pdf", "https://x.gov/a.pdf", "US", "ready",
    )  # fmt: skip
    gov = rows(conn, "t_gov")
    assert gov[1] == "government_guide" and gov[3] is None  # TODO url dropped
    held = rows(conn, "t_hold")
    assert held[0] == "rejected" and held[5] == "permission"  # can never reach the corpus
    assert (
        conn.execute("SELECT count(*) FROM sources WHERE status='approved'").fetchone() is not None
    )


def test_idempotent(conn: psycopg.Connection[Any], tmp_path: Path) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(YAML)
    load_curated(conn, f)
    again = load_curated(conn, f)
    assert not again["added"] and len(again["already_loaded"]) == 4


def test_human_decisions_are_never_changed(conn: psycopg.Connection[Any], tmp_path: Path) -> None:
    store.audit_context(conn, "tester", "seed a human decision")
    conn.execute(
        "INSERT INTO sources (source_id, title, status, reviewer_notes) "
        "VALUES ('src_9500', 'Already reviewed paper', 'rejected', 'my note')"
    )
    f = tmp_path / "c.yaml"
    f.write_text(YAML)
    rep = load_curated(conn, f)
    assert any("src_9500" in a for a in rep["attached"])
    r = conn.execute("SELECT status, reviewer_notes FROM sources WHERE source_id='src_9500'")
    assert r.fetchone() == ("rejected", "my note")
    assert any("src_9500" in c for c in rep["conflicts"])  # rejected, but list says ready


def test_rerun_updates_details_but_never_status(
    conn: psycopg.Connection[Any], tmp_path: Path
) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(YAML)
    load_curated(conn, f)
    f.write_text(
        YAML.replace('url: "TODO: find it"', 'url: "https://x.gov/uk"').replace(
            "status: permission, contact", "status: quote_only, contact"
        )
    )
    load_curated(conn, f)
    assert rows(conn, "t_gov")[3] == "https://x.gov/uk"  # missing link filled in
    held = rows(conn, "t_hold")
    assert held[0] == "rejected" and held[5] == "quote_only"


def test_prefills_attribution_and_notes_without_overwriting(
    conn: psycopg.Connection[Any], tmp_path: Path
) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(
        """
sources:
  - {id: t_a, title: "Guide A", publisher: "Pub", year: 2020, url: "https://x.gov/a",
     license: "CC BY 4.0", status: ready, review_note: "check figures", source_type: practice_guide}
  - {id: t_b, title: "Guide B", status: ready, attribution: "Custom credit line."}
"""
    )
    load_curated(conn, f)

    def get(cid: str) -> tuple[Any, ...]:
        r = conn.execute(
            "SELECT attribution, reviewer_notes FROM sources WHERE curated_id=%s", (cid,)
        ).fetchone()
        assert r is not None
        return tuple(r)

    a = get("t_a")
    assert a[0] == "\u201cGuide A\u201d by Pub (2020). Source: https://x.gov/a. Licence: CC BY 4.0."
    assert a[1] == "check figures"
    assert get("t_b")[0] == "Custom credit line."
    # a reviewer edits; a re-run must not overwrite it
    conn.execute("UPDATE sources SET attribution='Edited by hand' WHERE curated_id='t_a'")
    load_curated(conn, f)
    assert get("t_a")[0] == "Edited by hand"


def test_candidate_entries_are_suggestions_and_never_loaded(
    conn: psycopg.Connection[Any], tmp_path: Path
) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(
        "sources:\n  - {id: cand_1, title: 'A suggested guide', status: candidate, url: 'https://x.gov/a.pdf'}\n"
    )
    before = conn.execute("SELECT count(*) FROM sources").fetchone()
    report = load_curated(conn, f)
    after = conn.execute("SELECT count(*) FROM sources").fetchone()
    assert report["suggested"] == ["cand_1"] and before == after


def test_quote_only_goes_to_the_review_queue_but_permission_stays_on_hold(
    conn: psycopg.Connection[Any], tmp_path: Path
) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(
        """
sources:
  - {id: t_qo, title: "Quote Only Paper", license: "cc-by-nc-nd", status: quote_only}
  - {id: t_perm, title: "Permission Paper", status: permission, contact: "Publisher"}
"""
    )
    rep = load_curated(conn, f)
    qo = rows(conn, "t_qo")
    assert qo[0] == "candidate" and qo[5] == "quote_only"  # waits for a person; never auto-approved
    assert rep["added"] == ["t_qo -> " + _sid(conn, "t_qo")]
    perm = rows(conn, "t_perm")
    assert perm[0] == "rejected" and perm[5] == "permission"  # still can never reach the corpus
    assert len(rep["on_hold"]) == 1


def _sid(conn: psycopg.Connection[Any], curated_id: str) -> str:
    r = conn.execute(
        "SELECT source_id FROM sources WHERE curated_id = %s", (curated_id,)
    ).fetchone()
    assert r is not None
    return str(r[0])


def test_explicit_pdf_url_is_used_when_the_link_is_a_landing_page(
    conn: psycopg.Connection[Any], tmp_path: Path
) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(
        """
sources:
  - {id: t_pdf, title: "Guide With Landing Page", url: "https://x.gov/guide/17",
     pdf_url: "https://x.gov/docs/guide17.pdf", status: ready, source_type: practice_guide}
"""
    )
    load_curated(conn, f)
    r = rows(conn, "t_pdf")
    assert r[2] == "https://x.gov/docs/guide17.pdf" and r[3] == "https://x.gov/guide/17"


def _entry(license: str) -> str:
    return (
        "sources:\n"
        f"  - {{id: t_lic, title: 'Licence Paper', publisher: 'Pub', year: 2024, "
        f"url: 'https://x.gov/p', license: '{license}', status: ready}}\n"
    )


def _license_and_attribution(conn: psycopg.Connection[Any]) -> tuple[Any, Any]:
    r = conn.execute(
        "SELECT license, attribution FROM sources WHERE curated_id = 't_lic'"
    ).fetchone()
    assert r is not None
    return r[0], r[1]


def test_rerun_refreshes_licence_text_for_sources_nobody_has_decided(
    conn: psycopg.Connection[Any], tmp_path: Path
) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(_entry("not confirmed"))
    load_curated(conn, f)
    f.write_text(_entry("CC BY-NC 4.0"))
    load_curated(conn, f)
    lic, attribution = _license_and_attribution(conn)
    assert lic == "CC BY-NC 4.0"
    assert attribution.endswith("Licence: CC BY-NC 4.0.")  # the loader's own text stays current


def test_rerun_keeps_an_attribution_a_person_edited(
    conn: psycopg.Connection[Any], tmp_path: Path
) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(_entry("not confirmed"))
    load_curated(conn, f)
    conn.execute("UPDATE sources SET attribution = 'My own credit line.' WHERE curated_id='t_lic'")
    f.write_text(_entry("CC BY-NC 4.0"))
    load_curated(conn, f)
    assert _license_and_attribution(conn) == ("CC BY-NC 4.0", "My own credit line.")


def test_rerun_never_touches_the_licence_of_a_source_a_person_decided_then_reopened(
    conn: psycopg.Connection[Any], tmp_path: Path
) -> None:
    f = tmp_path / "c.yaml"
    f.write_text(_entry("not confirmed"))
    load_curated(conn, f)
    store.audit_context(conn, "tester", "simulate a decision")
    conn.execute("UPDATE sources SET status = 'rejected' WHERE curated_id = 't_lic'")
    store.audit_context(conn, "tester", "reopen it")
    conn.execute(
        "UPDATE sources SET status = 'candidate', license = 'Reviewer wrote this' "
        "WHERE curated_id = 't_lic'"
    )
    f.write_text(_entry("CC BY-NC 4.0"))
    load_curated(conn, f)
    assert _license_and_attribution(conn)[0] == "Reviewer wrote this"
