# b105-mermaid-pictures

The diagrams are pictures in the PDFs (B105).

## CHANGELOG

### Changed

- B105: `pnpm docs:pdf` draws each Mermaid diagram as a picture instead of printing its source.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B105 | Cloud thread (Claude Sonnet 5.6): the diagram pass of the PDF build, its filter, its tests. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                   | Recorded in full |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B105 | Decided by Claude: the diagrams are drawn by the mermaid-cli container design 09 §9.4 names, pinned by digest and with no network, as PDF drawings; a diagram that is not drawn fails the whole PDF build. | ADR 0001         |
