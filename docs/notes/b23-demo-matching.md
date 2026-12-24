# b23-demo-matching

The demo seed gains the rest of 02 §14.4: 8 passenger pins, 4 pending invites, 6 more pending requests (12 in all),
T0's trip day and inbox rows (B23 part 2). The demo scenes' own rows are unchanged.

Limits as built: the invites carry no route quote (no detour time or campus time); inbox rows cover seats and invites
only; Rana's Wednesday pin can be seconds past the 7-day horizon on a reset just after 17:29 on a Wednesday; without a
published live-location notice T0 has no live session.

## CHANGELOG

### Added

- B23: the demo data now has passenger pins, pending invites, twelve pending requests, the past trip day of one trip and inbox rows.

## AI-USAGE

| Date            | Step | What was done                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B23  | Cloud thread (Claude Sonnet): demo seed part 2, passenger pins, invites, requests, T0's trip day, inbox rows. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B23 | Decided by Claude: the demo seed leaves out invite IV1 of 02 §12.1 (Karim inviting Rana to T1), which 02 §14.4 names, because it would show on Rana's home and on Karim's T1 in two demo scenes. The 4 invites are between generated members on trips no scene uses. Seeded inbox rows are read except the invites', so no member a scene signs in as gains an unread one. | This note        |
