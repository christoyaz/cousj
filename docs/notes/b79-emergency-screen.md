# b79-emergency-screen

X5's screen (B79): M50 and its entry points, off behind `features.urgence`.

## CHANGELOG

### Added

- B79: the Emergency screen (112, 140, 125 and Share trip details), its button on the trip pages and the update
  screen, and its row in Settings; all hidden while `features.urgence` is off.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B79  | Cloud thread (Claude Sonnet): M50, its share text, the entry points and reads, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B79 | Decided by Claude (technical). The flag and numbers last read are kept on the phone, so the screen opens offline; with no copy and no answer it stays off, and a deep link goes to the start. The car is not in the share text until X1. Wording review (Claude): no "SOS", no monitoring promise; footer "CoUSJ does not monitor trips. In danger, call 112."; the three call names, share sentences and errors are as in `emergency.*`. Device and iOS behaviour: not yet run. | 05 M50           |
| Thu 24 Dec 2026 | B79 | Decided by Claude (technical; review). The trip button shows from T−60 while the trip is live and stays without Share once arrived or for a seat the card refuses. M50 opens as a normal page, as every route does today, not as a modal.                                                                                                                                                                                                                                        | 05 M50           |
| Fri 25 Dec 2026 | B79 | Decided by Claude (technical; review). A trip interrupted for an accident or an emergency opens M50 with no trip to share (03 TR-7). The app's own words name 112, 140 and 125; a number the server adds keeps the server's label. The "checked on" date stays in the server's setting and is not shown. Share trip details needs the server, so it fails without network; the calls do not.                                                                                     | 05 M50           |
