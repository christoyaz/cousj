# b36-pin-client

B36, part 2 of the pin edit: `quoteEdit` of `@cousj/api-client` sends the driver's moved pin. The answer's shape is
unchanged, so `@cousj/schemas` needs no change.

## CHANGELOG

### Added

- B36: `quoteEdit` takes an optional `pin` (`lat` and `lng` only) and sends it to the edit quote.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the api-client sends the moved pin of an edit. |
