# Licence checks, 2026-11-30 (two IES practice guides)

Dated proof for the Source License Checklist ("archive proof"). Raw copies of the pages and PDFs are kept
locally in `data/local/license_snapshots/` (not committed). Checked by Claude from a script, not by a
reviewer; approval in the admin queue is still required for both.

| Source | Pages opened (HTTP 200, 2026-11-30) | What it says |
|---|---|---|
| `ies_writing_2012`: *Teaching Elementary School Students to Be Effective Writers* (NCEE 2012-4058) | Page https://ies.ed.gov/ncee/wwc/PracticeGuide/17 (title matches; "Released: June 2012 (Revised October 2018)"). Full guide PDF https://ies.ed.gov/ncee/WWC/Docs/PracticeGuide/WWC_Elem_Writing_PG_Dec182018.pdf (118 pages; saved as `ies_writing_2012_guide.pdf`). | The page has no licence line. **PDF p.4: "This report is in the public domain. Although permission to reprint this publication is not necessary, the citation should be: Graham, S., Bollinger, A., Booth Olson, C., D'Aoust, C., MacArthur, C., McCutchen, D., & Olinghouse, N. (2012). Teaching elementary school students to be effective writers: A practice guide (NCEE 2012-4058)."** |
| `ies_english_learners_2007`: *Effective Literacy and English Language Instruction for English Learners in the Elementary Grades* (NCEE 2007-4011) | Page https://ies.ed.gov/ncee/wwc/PracticeGuide/6 (title matches; "Released: December 2007"). Full guide PDF https://ies.ed.gov/ncee/WWC/Docs/PracticeGuide/20074011.pdf (55 pages; saved as `ies_english_learners_2007_guide.pdf`). | The page has no licence line. **PDF p.4: "This report is in the public domain. While permission to reprint this publication is not necessary, the citation should be: Gersten, R., Baker, S.K., Shanahan, T., Linan-Thompson, S., Collins, P., & Scarcella, R. (2007). ... A Practice Guide (NCEE 2007-4011)."** |

**Recency (CLAUDE.md rule 5).** Both guides are older than ten years, so both are on the foundational
allow-list (`foundational_allow_list: true`), like the 2009 and 2010 IES guides already in the library.
The WWC page for the 2007 guide says it "has been updated": in April 2014 the WWC published *Teaching
Academic Content and Literacy to English Learners* (`ies_english_learners_2014`, already approved). The
2007 guide is the older version of that topic, kept as a foundational IES guide; reviewers can reject it
if the 2014 guide is enough.

## Wiley pages (Lindstrom-Sandahl 2023, Downing 2026)

Opened again on 2026-11-30 with a plain request: **HTTP 403 for both** (`https://doi.org/10.1002/dys.1751`
and `https://doi.org/10.1111/jcpp.70159`, both redirect to onlinelibrary.wiley.com). Not worked around.
The licence text in `curated_sources.yaml` for these two therefore comes from **Crossref (deposited by the
publisher)** and, for Downing, the White Rose repository, **not from the publisher page**:

- Lindstrom-Sandahl 2023: CC BY-NC 4.0 (Crossref). Allowed: the app is free and non-commercial (DECISIONS 2026-11-29).
- Downing 2026: CC BY 4.0 (Crossref) vs CC-BY 2.5 (repository). Both are CC BY, so the permissions are the same.

Both are `ready` as asked, so they appear in the review queue. Before approving, open the Wiley page in a
browser and attach a snapshot of its licence line (the form needs a snapshot anyway).
