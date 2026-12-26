# b104-demo-data

B104, the core part of demo data v2 (design 02 §14.4): every campus has a driver already making the trip both ways, and
there are two weeks of past commutes with their seats, chats and stops. 8 upcoming one-off trips leave CSM, CSH, CFDSS,
CIS, CLN, CLS, CZB and CZB-TAA (CST has U12; the weekly series make no trip on a holiday, so they cannot be counted on); 5 completed trips reach back
to 13 days, each with one completed seat of a generated member. No new upcoming trip goes to a campus (the 5 past ones
do, and a search never lists a past trip), and the one new upcoming trip that leaves CSH (F02) leaves a campus, so the
direction filter keeps it out of DS-06's search, which looks for trips to CSH. The search results of DS-04 and DS-06 are
the ones they were. Drivers of the new past trips already held the Verified mark, so no mark moves to a driver a scene
reads (Jad and the find-01 driver stay unmarked). Among the passengers of the 5 past trips, five newly get the
mark: Fadi Salameh, Aya Karam, Mira Haddad, Marc Saliba and Sarah Daher; no scene reads any of them (Marc Saliba's own
trips, the lapsed P09 and the new F07 from CIS, are in no scene either). Timing, measured on a cloud VM (not the student's PC): db reset 15 s,
seed load 3 s, and the whole `pnpm demo:reset --target local` about 65 s; the seed is 3 s of it, the rest is the reset,
Auth and Realtime steps, which this note leaves alone. The 30 s target is therefore not met by the whole command on that
VM. Two runs for the same instant give the same counts, trips and seats. Left out: ratings and wallet (extras, X4 and X6), which come with their own parts; a second CSH trip on a
Wednesday, which would change DS-06's result and is the demo script's question.

## CHANGELOG

### Changed

- B104: the demo seed has a driver to and from every campus and two weeks of past commutes.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B104 | Cloud thread (Claude Sonnet): demo density, from-campus trips and past commutes, test first. |
| Fri 25 Dec 2026 | B104 | Cloud thread (Claude Sonnet 5.6): review fixes (D12's passenger, two tests, this note).      |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                  | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B104 | Decided by Claude (technical; the student and the PC manager have not seen it): the density is added as 13 one-off trips in demo.json, no new layer, and no trip a demo scene reads is changed or joined. | This note        |

## steps-status

```yaml
steps:
  B104:
    status: in-progress
    notes: 'Base seed has pins, safety data and Verified histories. Core: density on every campus both ways, two weeks of past commutes. Missing: reset under 30 s (about 65 s on a cloud VM), extras data (ratings, wallet).'
```
