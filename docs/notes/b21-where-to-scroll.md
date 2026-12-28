# b21-where-to-scroll

In Android run 52202681251 (28 Dec), with the phone on its side, "Where to?" opened the trip form already scrolled
down, with the From/To card above the top edge: the campus list and the form were one scroll view to React, which kept
the list's position (read from the run's pictures by the PC manager, PR 1305). A short screen or large text would do
the same. Each now has its own scroll view, on "Where to?" and on the publish route step, which had the same shape. Not
yet seen on a run.

## CHANGELOG

### Fixed

- B21: the trip form opens at the top after a campus is picked, on "Where to?" and on Offer a ride.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Mon 28 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the trip form no longer keeps the list's scroll place. |
