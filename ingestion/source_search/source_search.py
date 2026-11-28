"""Search ERIC and OpenAlex for K-3 Science of Reading research.

Checks that both APIs are reachable and that our corpus rules work:
  - published in the last 10 years
  - peer-reviewed (ERIC) / journal articles (OpenAlex)
  - free full text, with the license recorded so Aidan can check it

Uses only the Python standard library, so there is nothing to install.

Usage:
    python source_search.py                      # run the default test topics
    python source_search.py --topic "decodable text" --rows 20
    python source_search.py --out results.json   # also save the results
    python source_search.py --starter-sources    # show the spreadsheet inventory

OpenAlex works best with a free API key (https://openalex.org/settings/api).
Set it as an environment variable; never commit it to the repo:
    export OPENALEX_API_KEY=your_key_here
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ERIC_URL = "https://api.ies.ed.gov/eric/"
OPENALEX_URL = "https://api.openalex.org/works"

DEFAULT_TOPICS = [
    "phonemic awareness",
    "phonics instruction",
    "decodable text",
    "letter-sound correspondence",
]

# Starter inventory from Science_of_Reading_Starter_Sources.xlsx. These are
# references for human review, not automatically approved or filtered results.
# Recent additions below were identified separately from the spreadsheet.
STARTER_SOURCES = [{'category': 'Foundational guide',
  'title': 'Improving Reading Comprehension in Kindergarten Through 3rd Grade',
  'author_publisher': 'IES / WWC',
  'year': 2010,
  'grade_band': 'K–3',
  'topic': 'Comprehension',
  'url': 'https://ies.ed.gov/ncee/wwc/practiceguide/14',
  'access_license_status': 'Federal guide; check item terms',
  'priority': 'Foundational',
  'intended_use': 'Comprehension strategies and lesson alignment'},
 {'category': 'Foundational report',
  'title': 'Report of the National Reading Panel: Teaching Children to Read',
  'author_publisher': 'NICHD / National Reading Panel',
  'year': 2000,
  'grade_band': 'K–5',
  'topic': 'Core reading components',
  'url': 'https://www.nichd.nih.gov/publications/pubs/nrp/report',
  'access_license_status': 'Federal report; check item terms',
  'priority': 'Historical',
  'intended_use': 'Foundational evidence; supplement with recent studies'},
 {'category': 'Practice guide',
  'title': 'Foundational Skills to Support Reading for Understanding in Kindergarten Through 3rd '
           'Grade',
  'author_publisher': 'IES / WWC',
  'year': 2016,
  'grade_band': 'K–3',
  'topic': 'Phonics and decoding',
  'url': 'https://ies.ed.gov/ncee/wwc/PracticeGuide/21',
  'access_license_status': 'Federal guide; verify revision 2019',
  'priority': 'High',
  'intended_use': 'Primary source for foundational reading advice'},
 {'category': 'Practice guide',
  'title': 'Providing Reading Interventions for Students in Grades 4–9',
  'author_publisher': 'IES / WWC',
  'year': 2022,
  'grade_band': '4–5',
  'topic': 'Fluency, decoding, comprehension',
  'url': 'https://ies.ed.gov/ncee/wwc/practiceguide/29',
  'access_license_status': 'Public domain stated in PDF',
  'priority': 'High',
  'intended_use': 'Grade 4–5 intervention advice'},
 {'category': 'Practice guide',
  'title': 'Teaching Academic Content and Literacy to English Learners in Elementary and Middle '
           'School',
  'author_publisher': 'IES / WWC',
  'year': 2014,
  'grade_band': 'K–5',
  'topic': 'English learners',
  'url': 'https://ies.ed.gov/ncee/wwc/PracticeGuide/19',
  'access_license_status': 'Federal guide; check item terms',
  'priority': 'Foundational',
  'intended_use': 'English learner instructional guidance'},
 {'category': 'Practice guide',
  'title': 'Assisting Students Struggling with Reading: Response to Intervention (RtI) and '
           'Multi-Tier Intervention in the Primary Grades',
  'author_publisher': 'IES / WWC',
  'year': 2009,
  'grade_band': 'K–3',
  'topic': 'Reading intervention',
  'url': 'https://ies.ed.gov/ncee/wwc/PracticeGuide/3',
  'access_license_status': 'Federal guide; check item terms',
  'priority': 'Historical',
  'intended_use': 'Small-group intervention design'},
 {'category': 'Practice guide',
  'title': 'Preparing Young Children for School',
  'author_publisher': 'IES / WWC',
  'year': 2022,
  'grade_band': 'Pre-K / K transition',
  'topic': 'Early literacy',
  'url': 'https://ies.ed.gov/ncee/wwc/PracticeGuide/30',
  'access_license_status': 'Federal guide; check item terms',
  'priority': 'Supplemental',
  'intended_use': 'Letters, sounds and shared reading'},
 {'category': 'Professional learning',
  'title': 'Professional Learning Communities Facilitator’s Guide: Foundational Skills to Support '
           'Reading for Understanding in Kindergarten Through 3rd Grade',
  'author_publisher': 'REL Southeast / IES',
  'year': 2016,
  'grade_band': 'K–3',
  'topic': 'Teacher professional learning',
  'url': 'https://ies.ed.gov/use-work/resource-library/resource/other-resource/professional-learning-communities-facilitators-guide-what-works-clearinghouse-practice-guide',
  'access_license_status': 'Federal resource; check item terms',
  'priority': 'High',
  'intended_use': 'Coaching prompts and reflection activities'},
 {'category': 'Peer-reviewed research',
  'title': 'Ending the Reading Wars: Reading Acquisition From Novice to Expert',
  'author_publisher': 'Castles, Rastle & Nation',
  'year': 2018,
  'grade_band': 'K–5',
  'topic': 'Reading acquisition',
  'url': 'https://doi.org/10.1177/1529100618772271',
  'access_license_status': 'Free access; reuse permission requires checking',
  'priority': 'High',
  'intended_use': 'Research overview beyond phonics'},
 {'category': 'Peer-reviewed research',
  'title': 'The Effect of Teacher Coaching on Instruction and Achievement: A Meta-Analysis of the '
           'Causal Evidence',
  'author_publisher': 'Kraft, Blazar & Hogan',
  'year': 2018,
  'grade_band': 'Teacher learning',
  'topic': 'Instructional coaching',
  'url': 'https://doi.org/10.3102/0034654318759268',
  'access_license_status': 'Publisher reuse terms to verify',
  'priority': 'High',
  'intended_use': 'Evidence for ongoing teacher coaching'},
 {'category': 'Mississippi standards',
  'title': '2025 Mississippi College- and Career-Readiness Standards for English Language Arts',
  'author_publisher': 'Mississippi Department of Education',
  'year': 2025,
  'grade_band': 'K–5',
  'topic': 'ELA standards',
  'url': 'https://www.mdek12.org/secondaryeducation/englishlanguage/',
  'access_license_status': 'Public state document; verify license',
  'priority': 'High',
  'intended_use': 'State-specific lesson plan alignment'},
 {'category': 'Mississippi standards',
  'title': '2016 & 2025 MS CCRS for ELA Comparison',
  'author_publisher': 'Mississippi Department of Education',
  'year': 2025,
  'grade_band': 'K–5',
  'topic': 'Standards transition',
  'url': 'https://www.mdek12.org/secondaryeducation/englishlanguage/',
  'access_license_status': 'Public state document; verify license',
  'priority': 'Medium',
  'intended_use': 'Compare standards versions'},
 {'category': 'Mississippi resource',
  'title': 'Instructional Planning Guides for English Language Arts K–12',
  'author_publisher': 'Mississippi Department of Education',
  'year': None,
  'grade_band': 'K–5',
  'topic': 'Instructional planning',
  'url': 'https://www.mdek12.org/academiceducation/mississipp-college-and-career-readiness-standards/',
  'access_license_status': 'Public state document; verify license',
  'priority': 'High',
  'intended_use': 'State-specific lesson planning'},
 {'category': 'Federal practice guide',
  'title': 'Teaching Elementary School Students to Be Effective Writers',
  'author_publisher': 'IES / WWC',
  'year': 2012,
  'grade_band': 'K–5',
  'topic': 'Writing and literacy',
  'url': 'https://ies.ed.gov/ncee/WWC/PracticeGuides',
  'access_license_status': 'Federal guide; verify revision 2018',
  'priority': 'Supplemental',
  'intended_use': 'Related writing instruction; secondary priority'},
 {'category': 'Research / professional learning',
  'title': 'Professional Learning Community Participant Activities for Foundational Reading Skills',
  'author_publisher': 'REL Southeast / IES',
  'year': 2016,
  'grade_band': 'K–3',
  'topic': 'Professional learning',
  'url': 'https://ies.ed.gov/ncee/wwc/PracticeGuide/21',
  'access_license_status': 'Federal resource; check item terms',
  'priority': 'Medium',
  'intended_use': 'Reflection and synthetic coaching scenario design'},
 {'category': 'Federal guide',
  'title': 'Improving Adolescent Literacy: Effective Classroom and Intervention Practices',
  'author_publisher': 'IES / WWC',
  'year': 2008,
  'grade_band': 'Upper grades; transfer caution',
  'topic': 'Reading intervention',
  'url': 'https://ies.ed.gov/ncee/WWC/PracticeGuides',
  'access_license_status': 'Federal guide; check item terms',
  'priority': 'Low',
  'intended_use': 'Background only; outside core K–5 scope'},
 {'category': 'Federal guide',
  'title': 'Effective Literacy and English Language Instruction for English Learners in the '
           'Elementary Grades',
  'author_publisher': 'IES / WWC',
  'year': 2007,
  'grade_band': 'K–5',
  'topic': 'English learners',
  'url': 'https://ies.ed.gov/ncee/wwc/practiceguide/6',
  'access_license_status': 'Federal guide; check item terms',
  'priority': 'Historical / superseded',
  'intended_use': 'Historical comparison; updated by 2014 guide'},
 {'category': 'Federal research resource',
  'title': 'Professional Learning Community resources for foundational reading skills',
  'author_publisher': 'REL Southeast / IES',
  'year': 2016,
  'grade_band': 'K–3',
  'topic': 'Professional development',
  'url': 'https://ies.ed.gov/ncee/wwc/PracticeGuide/21',
  'access_license_status': 'Check exact resource/item license',
  'priority': 'Supplemental',
  'intended_use': 'Video and implementation materials; overlaps with PLC guide'}]


# Recent special education and reading-intervention candidates. Dates reflect
# publication, not webpage upload dates; None means the date needs checking.
STARTER_SOURCES.extend([
    {
        "category": "Special education research",
        "title": "The Relative Effects of Instruction Linking Word Reading and Word Meaning Compared to Word Reading Instruction Alone on the Accuracy, Fluency, and Word Meaning Knowledge of 4th-5th Grade Students With Dyslexia",
        "author_publisher": "Austin, Vaughn, Clemens, Pustejovsky & Boucher",
        "year": 2022, "grade_band": "4–5", "topic": "Dyslexia; word reading and meaning",
        "url": "https://pubmed.ncbi.nlm.nih.gov/36381297/",
        "access_license_status": "Free full text in PMC; verify reuse terms",
        "priority": "High", "intended_use": "Experimental study of integrated word reading and meaning instruction; review study limitations",
    },
    {
        "category": "Special education research review",
        "title": "In Need of a Research Base: Evidence-Based Reading Interventions for Elementary Students with Overlapping EBD and LD",
        "author_publisher": "Learning Disabilities: A Contemporary Journal",
        "year": 2023, "grade_band": "Elementary", "topic": "Reading difficulties; emotional and behavioral disorders; learning disabilities",
        "url": "https://eric.ed.gov/?id=EJ1399547",
        "access_license_status": "Full text available; verify reuse terms",
        "priority": "High", "intended_use": "Review evidence and research gaps for students with overlapping behavioral and reading needs",
    },
    {
        "category": "Special education research",
        "title": "Effects of a phonics intervention in a randomized controlled study in Swedish second-grade students at risk of reading difficulties",
        "author_publisher": "Lindström-Sandahl, Elwér, Samuelsson & Danielsson",
        "year": 2023, "grade_band": "2", "topic": "Phonics; reading difficulties; special education teachers",
        "url": "https://doi.org/10.1002/dys.1751",
        "access_license_status": "Open access; verify license and ingestion rights",
        "priority": "Medium", "intended_use": "Individual phonics intervention; Swedish language context requires caution when applying to English",
    },
    {
        "category": "Reading intervention research",
        "title": "Decoding and vocabulary improvements mediate sustained gains in reading comprehension: Evidence from a randomised controlled trial of a multi-component reading intervention",
        "author_publisher": "Downing, Clark, Evans-Jones and colleagues",
        "year": 2026, "grade_band": "Ages 7–9", "topic": "Reading difficulties; decoding; vocabulary; comprehension",
        "url": "https://eprints.whiterose.ac.uk/id/eprint/240078/",
        "access_license_status": "Full text available; verify license and ingestion rights",
        "priority": "High", "intended_use": "Randomized trial in English-speaking children with reading difficulties; review UK context and study limitations",
    },
    {
        "category": "Special education guidance",
        "title": "Tip Sheet: Understanding and Teaching Students with Dyslexic Characteristics",
        "author_publisher": "Regional Educational Laboratory Central / IES",
        "year": None, "grade_band": "Early grades", "topic": "Dyslexia; explicit instruction; progress monitoring",
        "url": "https://ies.ed.gov/sites/default/files/rel-central/document/2026/07/REL-CE-DyslexicCharacteristicsTips.pdf",
        "access_license_status": "Federal resource; verify publication date and reuse terms",
        "priority": "High", "intended_use": "Teacher-facing strategies; guidance rather than a primary study",
    },
])

# Licenses we can store and reuse. Anything else, or missing, goes to manual review.
ALLOWED_LICENSES = {
    "cc0", "public-domain", "cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nc-sa",
    "cc-by-nd", "cc-by-nc-nd",
}

TIMEOUT_SECONDS = 30


def default_since_year(today: dt.date | None = None) -> int:
    """The 10-year rule: e.g. in 2026 we accept 2016 and later."""
    today = today or dt.date.today()
    return today.year - 10


# --------------------------------------------------------------------------- #
# URL builders (kept separate so tests can check them without the network)
# --------------------------------------------------------------------------- #

def build_eric_url(topic: str, since_year: int, rows: int, until_year: int | None = None) -> str:
    until_year = until_year or dt.date.today().year
    query = (
        f'"{topic}" AND peerreviewed:T AND e_fulltextauth:1 '
        f"AND publicationdateyear:[{since_year} TO {until_year}]"
    )
    params = {
        "search": query,
        "fields": "id,title,author,publicationdateyear,peerreviewed,e_fulltextauth,url,source,publicationtype",
        "rows": str(rows),
        "format": "json",
    }
    return ERIC_URL + "?" + urllib.parse.urlencode(params)


def build_openalex_url(topic: str, since_year: int, rows: int, api_key: str | None = None) -> str:
    filters = ",".join([
        "is_oa:true",
        f"from_publication_date:{since_year}-01-01",
        "type:article",
        "primary_location.source.type:journal",  # drops dissertations and repository copies
    ])
    params = {
        "search": topic,
        "filter": filters,
        "per_page": str(rows),
        "select": "id,doi,title,publication_year,authorships,open_access,best_oa_location,primary_location",
    }
    if api_key:
        params["api_key"] = api_key
    return OPENALEX_URL + "?" + urllib.parse.urlencode(params)


# --------------------------------------------------------------------------- #
# Response parsers -> one shared record shape (matches our citation schema)
# --------------------------------------------------------------------------- #

def parse_eric(payload: dict) -> tuple[int, list[dict]]:
    response = payload.get("response", {})
    records = []
    for doc in response.get("docs", []):
        eric_id = doc.get("id", "")
        records.append({
            "source_api": "eric",
            "source_id": eric_id,
            "title": doc.get("title", ""),
            "authors": doc.get("author", []),
            "year": doc.get("publicationdateyear"),
            "doi": doc.get("url") if "doi.org" in (doc.get("url") or "") else None,
            "landing_url": f"https://eric.ed.gov/?id={eric_id}",
            "pdf_url": f"https://files.eric.ed.gov/fulltext/{eric_id}.pdf" if doc.get("e_fulltextauth") == 1 else None,
            "is_open_access": doc.get("e_fulltextauth") == 1,
            "peer_reviewed": doc.get("peerreviewed") == "T",
            "license": None,  # ERIC does not report a reuse license
            "journal": doc.get("source"),
        })
    return response.get("numFound", 0), records


def parse_openalex(payload: dict) -> tuple[int, list[dict]]:
    records = []
    for work in payload.get("results", []):
        best = work.get("best_oa_location") or {}
        primary = work.get("primary_location") or {}
        source = primary.get("source") or {}
        records.append({
            "source_api": "openalex",
            "source_id": work.get("id", ""),
            "title": work.get("title") or "",
            "authors": [
                (a.get("author") or {}).get("display_name", "")
                for a in work.get("authorships", [])
            ],
            "year": work.get("publication_year"),
            "doi": work.get("doi"),
            "landing_url": best.get("landing_page_url") or work.get("doi"),
            "pdf_url": best.get("pdf_url"),
            "is_open_access": (work.get("open_access") or {}).get("is_oa", False),
            "peer_reviewed": None,  # OpenAlex does not report peer review
            "license": best.get("license"),
            "journal": source.get("display_name"),
        })
    return payload.get("meta", {}).get("count", 0), records


# --------------------------------------------------------------------------- #
# Corpus rules
# --------------------------------------------------------------------------- #

def check_record(record: dict, since_year: int) -> dict:
    """Add a 'status' and the reasons for it. Nothing is auto-approved:
    'candidate' still goes to the Notion Sources review queue."""
    problems = []
    if not record.get("year") or record["year"] < since_year:
        problems.append(f"older than {since_year}")
    if not record.get("is_open_access"):
        problems.append("not open access")
    if record.get("peer_reviewed") is False:
        problems.append("not peer-reviewed")

    license_ = record.get("license")
    if license_ is None:
        license_status = "unknown - needs license check"
    elif license_ in ALLOWED_LICENSES:
        license_status = "ok"
    else:
        license_status = f"not allowed ({license_})"
        problems.append(f"license {license_}")

    record = dict(record)
    record["license_status"] = license_status
    record["problems"] = problems
    record["status"] = "rejected" if problems else "candidate"
    return record


# --------------------------------------------------------------------------- #
# Network
# --------------------------------------------------------------------------- #

def fetch_json(url: str) -> dict:
    request = urllib.request.Request(url, headers={"User-Agent": "SoR-Assistant-source-check/0.1"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return json.loads(response.read().decode("utf-8"))


def search(topic: str, since_year: int, rows: int, api_key: str | None) -> dict:
    result = {"topic": topic, "eric": {}, "openalex": {}}
    for name, url, parser in [
        ("eric", build_eric_url(topic, since_year, rows), parse_eric),
        ("openalex", build_openalex_url(topic, since_year, rows, api_key), parse_openalex),
    ]:
        try:
            total, records = parser(fetch_json(url))
            result[name] = {
                "ok": True,
                "total_found": total,
                "records": [check_record(r, since_year) for r in records],
            }
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            result[name] = {"ok": False, "error": str(exc), "records": []}
    return result


def print_summary(results: list[dict]) -> None:
    for res in results:
        print(f'\n=== "{res["topic"]}" ===')
        for api in ("eric", "openalex"):
            r = res[api]
            if not r["ok"]:
                print(f"  {api:9} FAILED: {r['error']}")
                continue
            candidates = sum(1 for rec in r["records"] if rec["status"] == "candidate")
            unknown_license = sum(1 for rec in r["records"] if rec["license"] is None)
            print(f"  {api:9} found {r['total_found']:>6}  | showing {len(r['records'])}"
                  f"  | candidates {candidates}  | license unknown {unknown_license}")
            for rec in r["records"][:3]:
                print(f"     - [{rec['year']}] {rec['title'][:80]}  ({rec['status']})")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--starter-sources", action="store_true", help="print the starter inventory as JSON (no API calls)")
    parser.add_argument("--topic", action="append", help="search topic (repeatable); default: 4 test topics")
    parser.add_argument("--rows", type=int, default=10, help="results per API per topic (default 10)")
    parser.add_argument("--since", type=int, default=default_since_year(), help="earliest year (default: 10 years ago)")
    parser.add_argument("--out", help="save full results to this JSON file")
    args = parser.parse_args(argv)

    if args.starter_sources:
        print(json.dumps(STARTER_SOURCES, indent=2, ensure_ascii=False))
        return 0

    api_key = os.environ.get("OPENALEX_API_KEY")
    if not api_key:
        print("Note: OPENALEX_API_KEY is not set. OpenAlex will use a small shared daily budget.\n"
              "      Get a free key at https://openalex.org/settings/api", file=sys.stderr)

    results = [search(t, args.since, args.rows, api_key) for t in (args.topic or DEFAULT_TOPICS)]
    print_summary(results)

    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump({"since_year": args.since, "results": results}, f, indent=2, ensure_ascii=False)
        print(f"\nSaved full results to {args.out}")

    all_ok = all(r[api]["ok"] for r in results for api in ("eric", "openalex"))
    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
