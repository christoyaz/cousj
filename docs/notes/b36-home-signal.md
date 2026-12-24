# b36-home-signal

Home (M11) read again only on focus and on return to the foreground, so a request, an accepted seat or a started trip
showed on the bell but not on the card until a tab change. It now also reads again when a notification arrives or the
user: topic joins (the
shell's one `user:` topic listener raises the same signal the bell and the inbox already use; 05 §7.2 `['home']` and
§8). One read per signal; a signal raised before Home opened reads nothing more; a failed re-read keeps the card shown.
Found by the stale-screens read of 24 Dec (audits/stale-screens-24dec.md, fault 1).

## CHANGELOG

### Fixed

- Home shows a new request, an accepted seat or a started trip as soon as its notification arrives.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): Home reads again on a notification signal, test first. |
