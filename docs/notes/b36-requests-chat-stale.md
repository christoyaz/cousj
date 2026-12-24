# b36-requests-chat-stale

Found by the stale-screens read of 24 Dec (audits/stale-screens-24dec.md, faults 4, 6 and 7). Built on step b33-lists-live
(`useReadAgain`).

- M29 (the request page) reads again on each notification and on the return to the front, never on mount, as 05 §7.2
  already says for `['request', id]`: a request its passenger took back no longer keeps Accept. A re-read that gets no
  answer keeps the request shown (the next signal reads again); the Try again button still shows the error.
  A read does not start while my own Accept or Decline is on its way, and a later read that finds the request answered
  as I tried to answer it is my answer arriving (the trip opens), not "no longer open".
- M42 (the thread): a read of newer messages that got no answer is made again after 10 s (one timer, none while reads
  answer), so the message that asked for it is not left unseen until the next one arrives. The first join of the topic
  reads once, as each rejoin does, since a message stored between the first read and the first join is never announced.

## CHANGELOG

### Fixed

- A request page left open no longer offers Accept after the request was taken back, and a chat message is not missed
  after one lost read or one stored just before the thread joined.

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the request page and the thread read again where they were stale, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                       | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude (technical; the student and the PC manager have not seen it): a lost read of newer chat messages is made again after 10 s and the first join reads once, instead of waiting for the next event; the request page keeps its request when a background re-read gets no answer. | This note        |
