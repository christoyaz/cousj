# b105-pdf-documents

`pnpm docs:pdf` builds every written deliverable, not only the index (B105).

## CHANGELOG

### Added

- B105: a PDF for each written deliverable (TD, IG, DG, UG, the French quick start, SD, FS, AG, handover plan), each with its « Synthèse » first; the French « Synthèse » of the functional specification.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B105 | Cloud thread (Claude Sonnet 5.6): added every deliverable to the PDF build, test first, and ran it in the pinned pandoc image.                     |
| Sat 26 Dec 2026 | B105 | Open: the mermaid diagrams still print as their source text (09 §9.4 asks for drawn pictures), and links between files do not work inside one PDF. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                   | Source              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Sat 26 Dec 2026 | B105 | Decided by Claude: the French cover subtitles design 09 does not name are « Documentation technique », « Guide utilisateur », « Dossier de sécurité et de protection des données », « Plan de passation ». | `tools/docs/pdf.ts` |
