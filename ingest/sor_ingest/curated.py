"""Load curated_sources.yaml into the review queue.

Nothing here approves anything, and a decision a human already made is never changed: a source that
is already approved or rejected only gets its curation metadata attached (and any disagreement is
reported). A human still attaches the license snapshot and clicks Approve in the admin page.

  ready / verify / quote_only -> status 'candidate' (shows in the review queue). quote_only
                         (CC BY-NC-ND, decision 2026-11-29) keeps curation_status 'quote_only':
                         once a person approves it, answers may only quote it word for word.
  candidate           -> NOT loaded. Only suggested; licence review decides if 'ready'
  permission          -> status 'rejected' with an ON HOLD note, so it can never reach the
                         corpus but stays visible. Re-open it by getting permission, then
                         changing the status in the YAML and re-running.
"""

from __future__ import annotations

import difflib
import html
import re
from pathlib import Path
from typing import Any

import psycopg
import yaml

from .store import audit_context

CURATED_FILE = Path(__file__).resolve().parent.parent / "curated_sources.yaml"
HOLD = {"permission"}
HOLD_TEXT = {
    "permission": "ON HOLD: rights reserved. Ask the publisher/authors for permission first.",
}


def _url_fields(url: str | None) -> tuple[str | None, str | None, str | None]:
    """(landing url, pdf url, doi). 'TODO...' placeholders become None."""
    if not url or url.upper().startswith("TODO"):
        return None, None, None
    if url.startswith("https://doi.org/"):
        return url, None, url.removeprefix("https://doi.org/")
    if url.lower().endswith(".pdf"):
        return url, url, None
    return url, None, None


def _note(entry: dict[str, Any]) -> str | None:
    parts = []
    if entry.get("note"):
        parts.append(entry["note"])
    if entry.get("contact"):
        parts.append(f"Contact: {entry['contact']}")
    if str(entry.get("url", "")).upper().startswith("TODO"):
        parts.append(f"URL still to find ({entry['url']})")
    return " ".join(parts) or None


def default_attribution(entry: dict[str, Any]) -> str:
    """Attribution text pre-filled in the review form. A curated 'attribution' wins; otherwise it is
    built from the entry (title, publisher, year, link, licence) for the reviewer to check."""
    if entry.get("attribution"):
        return str(entry["attribution"]).strip()
    parts = [f"\u201c{html.unescape(entry['title'])}\u201d"]
    if entry.get("publisher"):
        parts.append(f"by {entry['publisher']}")
    if entry.get("year"):
        parts.append(f"({entry['year']})")
    text = " ".join(parts) + "."
    url = str(entry.get("url") or "")
    if url.startswith("http"):
        text += f" Source: {url}."
    if entry.get("license"):
        text += f" Licence: {entry['license']}."
    return text


def _prefill(conn: psycopg.Connection[Any], entry: dict[str, Any]) -> None:
    """Fill the review form's attribution and reviewer notes for a source still waiting for review.
    Never overwrites text a person already wrote; never touches decided sources.

    For a source nobody has ever decided, the licence text is also refreshed from the list (it is
    only a pre-fill until a person approves), and so is an attribution that is still exactly the
    text this loader generated from the old values. Anything a person edited stays as it is."""
    conn.execute(
        """UPDATE sources SET attribution = COALESCE(NULLIF(attribution, ''), %s),
             reviewer_notes = COALESCE(NULLIF(reviewer_notes, ''), %s)
           WHERE curated_id = %s AND status = 'candidate'""",
        (default_attribution(entry), entry.get("review_note") or None, entry["id"]),
    )
    row = conn.execute(
        """SELECT source_id, title, publisher, year, url, license, attribution FROM sources
           WHERE curated_id = %s AND status = 'candidate'
             AND NOT EXISTS (SELECT 1 FROM source_audit a WHERE a.source_id = sources.source_id
                             AND a.from_status IN ('approved', 'rejected'))""",
        (entry["id"],),
    ).fetchone()
    if row is None or not entry.get("license"):
        return
    sid, title, publisher, year, url, old_license, attribution = row
    old = {"title": title, "publisher": publisher, "year": year, "url": url, "license": old_license}
    if attribution == default_attribution(old):  # still the loader's own text: keep it current
        attribution = default_attribution(entry)
    conn.execute(
        "UPDATE sources SET license = %s, attribution = %s WHERE source_id = %s",
        (entry["license"], attribution, sid),
    )


def _norm(title: str) -> str:
    t = re.sub(r"\(.*?\)", " ", html.unescape(title).lower())
    return " ".join(re.sub(r"[^a-z0-9]+", " ", t).split())


def _find_existing(
    conn: psycopg.Connection[Any], title: str, url: str | None, doi: str | None
) -> tuple[str, str] | None:
    """An already-known source (found by search or an earlier allow-list) = same DOI/URL, or a
    near-identical title. Returns (source_id, status)."""
    rows = conn.execute(
        "SELECT source_id, status, title, lower(doi), url FROM sources WHERE curated_id IS NULL"
    ).fetchall()
    target = _norm(title)
    for sid, status, t, d, u in rows:
        if (doi and d == doi.lower()) or (url and u and u.rstrip("/") == url.rstrip("/")):
            return sid, status
        if difflib.SequenceMatcher(None, target, _norm(t)).ratio() >= 0.9:
            return sid, status
    return None


def load_curated(conn: psycopg.Connection[Any], path: Path = CURATED_FILE) -> dict[str, Any]:
    entries: list[dict[str, Any]] = yaml.safe_load(path.read_text(encoding="utf-8"))["sources"]
    report: dict[str, Any] = {"added": [], "on_hold": [], "attached": [], "already_loaded": [],
                              "conflicts": []}  # fmt: skip
    for e in entries:
        cur = e["status"]
        if cur not in {"ready", "verify", "candidate", "quote_only"} | HOLD:
            raise ValueError(f"{e['id']}: unknown status {cur!r}")
        if cur == "candidate":  # only suggested: nothing is loaded until the licence review
            report.setdefault("suggested", []).append(e["id"])
            continue
        title = html.unescape(e["title"])
        url, pdf_url, doi = _url_fields(e.get("url"))
        pdf_url = e.get("pdf_url") or pdf_url  # an explicit PDF link wins over a landing-page url
        held = cur in HOLD
        role = e.get("evidence_role") or (
            "summary" if e.get("source_type") == "government_guide" else "primary"
        )
        meta = (
            e["id"], e.get("publisher"), e.get("jurisdiction"), e.get("priority"),
            e.get("used_for", []), bool(e.get("foundational_allow_list", False)), cur, _note(e),
            role,
        )  # fmt: skip
        if conn.execute("SELECT 1 FROM sources WHERE curated_id = %s", (e["id"],)).fetchone():
            # Re-run: refresh curation details and fill in a missing link. Never touch status.
            conn.execute(
                """UPDATE sources SET publisher=%s, jurisdiction=%s, priority=%s, used_for=%s,
                     foundational_allow_list=%s, curation_status=%s, curation_note=%s,
                     evidence_role=%s, url=COALESCE(url, %s), pdf_url=COALESCE(pdf_url, %s),
                     doi=COALESCE(doi, %s) WHERE curated_id=%s""",
                (*meta[1:], url, pdf_url, doi, e["id"]),
            )
            _prefill(conn, e)
            report["already_loaded"].append(e["id"])
            continue
        found = _find_existing(conn, title, url, doi)
        if found:
            sid, status = found
            conn.execute(
                """UPDATE sources SET curated_id=%s, publisher=%s, jurisdiction=%s, priority=%s,
                     used_for=%s, foundational_allow_list=%s, curation_status=%s, curation_note=%s,
                     evidence_role=%s, url=COALESCE(url, %s), pdf_url=COALESCE(pdf_url, %s)
                   WHERE source_id=%s""",
                (*meta, url, pdf_url, sid),
            )
            if status == "candidate" and held:  # undecided and on hold: park it
                audit_context(conn, "curated-loader", HOLD_TEXT[cur])
                conn.execute(
                    """UPDATE sources SET status=%s, reviewer_notes=%s,
                         license=COALESCE(license, %s) WHERE source_id=%s""",
                    (
                        "rejected" if held else "candidate",
                        HOLD_TEXT.get(cur),
                        e.get("license"),
                        sid,
                    ),
                )
            elif (status == "approved" and held) or (status == "rejected" and not held):
                report["conflicts"].append(
                    f"{sid} is {status} but curated list says {cur} ({e['id']})"
                )
            _prefill(conn, e)
            report["attached"].append(f"{e['id']} -> {sid} ({status})")
            continue
        row = conn.execute(
            "SELECT COALESCE(MAX(substring(source_id from 5)::int), 0) + 1 FROM sources"
        ).fetchone()
        if row is None:
            raise RuntimeError("could not compute next source id")
        sid = f"src_{row[0]:04d}"
        if held:
            audit_context(conn, "curated-loader", HOLD_TEXT[cur])
        conn.execute(
            """INSERT INTO sources (source_id, title, authors, year, doi, url, pdf_url,
                 discovered_from, curated_id, publisher, jurisdiction, priority, used_for,
                 foundational_allow_list, curation_status, curation_note, evidence_role, status,
                 reviewer_notes, license, source_type)
               VALUES (%s,%s,%s,%s,%s,%s,%s,'curated',%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (
                sid, title, [e["publisher"]] if e.get("publisher") else [], e.get("year"),
                doi, url, pdf_url, *meta, "rejected" if held else "candidate",
                HOLD_TEXT.get(cur), e.get("license"), e.get("source_type", "study"),
            ),
        )  # fmt: skip
        _prefill(conn, e)
        report["on_hold" if held else "added"].append(f"{e['id']} -> {sid}")
    return report
