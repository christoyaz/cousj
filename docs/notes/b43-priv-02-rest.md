# b43-priv-02-rest

PT-PRIV-02, the deletion attack test: rides, words, the export file and the later retention runs.

## CHANGELOG

### Security

- B43: the deletion attack test (PT-PRIV-02) now drives rides, cancel reasons, contest and invite notes, seat pickup names, the trip edit history, the export file's removal and the retention runs up to 14 months.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B43  | Cloud thread (Claude Sonnet): extended PT-PRIV-02 to rides and words; the one fault this extension found (a deleted rider's pickup left in the driver's trip route) was fixed first in PR 1228. |
