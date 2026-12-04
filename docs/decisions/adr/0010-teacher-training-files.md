# ADR 0010: teachers add their own training files as private sources

Date: 2026-12-03. Status: accepted (requested by Viktoriia).

## Context
Teachers want answers to use the handouts and slides from the PD they attended (for example a handout on the /sh/ digraph),
next to the research library. Those files are not licensed research, can contain student names, and belong to one teacher.

## Decision
- **Private and owner-scoped.** New tables `training_files` and `teacher_passages` (migration 0024). Every row has an `owner`;
  every query, including retrieval, filters on it in the SQL. They are never part of `retrievable_passages`, the library
  export, evals or admin source review. Deleting a file or a training deletes its passages (foreign-key cascade).
- **We keep the text, not the file.** PDF (pypdf), Word (python-docx) or .txt is read in memory, the type is checked by content,
  every block goes through the Presidio redaction, then the same chunker as the ingest pipeline and the same local BGE-small
  embeddings. Redacted text chunks are stored; the original bytes are not. Extract, redact, embed and store run in one transaction.
  Nothing from a file is logged (counts only). Scanned PDFs are refused with a plain message.
- **Research leads.** A question still needs at least one library passage above the threshold; at most 3 of her passages are
  added after them (same 0.62 minimum). Her passages are tagged `kind="your_training"` to the prompt, verifier, answer and Sources panel.
- **Her training never counts as evidence.** The evidence label is computed from library passages only; an answer that rests
  only on her files is at most "Not sure yet". The norms gate (a stated number for the grade) is checked on library passages only.
  The prompt tells the model to say so when her material differs from the research (for example three-cueing).
- **Shown separately.** Claims that rest only on her files appear under "From your training" with a green badge and a
  sentence that they do not change how sure we are; her sources have no link and no year or type. `query_log` never
  holds her wording or her passage ids.
- **Scope.** Used by Ask and lesson-plan drafting. Not used by stories, the stuck-reader helper or refreshers.
- Limits: 5 files per training, 10 MB each, 300 PDF pages, 30 uploads per hour per teacher (in memory, per task).

## Consequences
- The API image now copies `ingest/sor_ingest/chunking.py` so both pipelines cut text the same way.
- A saved answer keeps the text of the passage it cited, so removing a file does not change answers she already saved.
