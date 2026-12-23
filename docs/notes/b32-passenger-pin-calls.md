# b32-passenger-pin-calls

B32 passenger side, part 1: the typed calls and parsers for posting, listing and removing a request pin.

## CHANGELOG

### Added

- B32: `createPassengerRequest`, `listMyPassengerRequests` and `cancelPassengerRequest` in `@cousj/api-client`, with the parsers of their answers in `@cousj/schemas`. A card keeps only what the Sent card shows and drops the pin's own coordinates; a malformed answer is refused whole. No screen uses them yet.

## AI-USAGE

| Date            | Step | What was done                                                                                            |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B32  | Cloud thread (Claude Sonnet): the client calls and parsers of the passenger's request pin (part 1 of 2). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B32 | Decided by Claude: the passenger's side of B32 is two pull requests. Part 1 (this one) is the calls and parsers over the pin RPCs that already exist (`create_passenger_request`, `list_my_passenger_requests`, `cancel_passenger_request`), so no migration. Part 2 is the M24 sheet, the Post my request bar on M23 and the Sent card with Remove on M13. The parsed card drops the pin's coordinates: the Sent card shows only the area label, so a screen never holds the point. | This note.       |
