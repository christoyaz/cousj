# b104-demo-data

B104, the core part of demo data v2 (design 02 §14.4): every campus has a driver already making the trip both ways, and
there are two weeks of past commutes with their seats, chats and stops. 8 upcoming one-off trips leave CSM, CSH, CFDSS,
CIS, CLN, CLS, CZB and CZB-TAA (CST has U12; the weekly series make no trip on a holiday, so they cannot be counted on); 5 completed trips reach back
to 13 days, each with one completed seat of a generated member. No new trip goes to a campus
and none leaves CST, so the search results of the demo scenes (DS-04, DS-06) are the ones they were. Drivers of the new
past trips are generated drivers who already held the Verified mark, so no mark moves to a driver a scene reads
(Jad and the find-01 driver stay unmarked). A reset stays at 3 s for the load itself (db reset 14 s; the Auth and
Realtime steps make the rest) and gives the same counts and the same trips and seats when run twice for the same
instant. Left out: ratings and wallet (extras, X4 and X6), which come with their own parts; a second CSH trip on a
Wednesday, which would change DS-06's result and is the demo script's question.

## CHANGELOG

### Changed

- B104: the demo seed has a driver to and from every campus and two weeks of past commutes.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B104 | Cloud thread (Claude Sonnet): demo density, from-campus trips and past commutes, test first. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                  | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B104 | Decided by Claude (technical; the student and the PC manager have not seen it): the density is added as 13 one-off trips in demo.json, no new layer, and no trip a demo scene reads is changed or joined. | This note        |
