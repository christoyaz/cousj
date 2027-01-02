# b105-pdf-links-annexes

The PDF build: links that work, the generated pages as annexes of the technical documentation (issue 1476, lane 1).

## CHANGELOG

### Fixed

- Docs PDFs: links between chapters now lead somewhere, the technical documentation carries its generated pages as
  annexes, and a table too wide or too tall for the page is no longer cut.

## AI-USAGE

| Date           | Step | What was done                                                                                   |
| -------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Fri 1 Jan 2027 | B105 | Cloud thread (Claude Sonnet, reviewed by Claude Opus): PDF links, TD annexes, wide tables, ERD. |

## decisions-log

| Date           | Id   | Decision                                                                                                                                                                                                                                                                                                        |
| -------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fri 1 Jan 2027 | B105 | Decided by Claude: in the PDFs a link to a file of the same document is an anchor and any other relative link points at the repository at the built commit; a table of nine columns or more, or with a cell over 600 characters, prints as one entry a row; the ERD prints in parts. The Markdown is unchanged. |     |
