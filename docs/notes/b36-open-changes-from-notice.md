# b36-open-changes-from-notice

B36 (DS-09, M32): a tap on a "trip changed" inbox row or push opens the changes sheet over the trip.

## CHANGELOG

### Added

- B36: tapping a "trip changed" notice in the inbox, or its push, opens the trip with the change sheet (Keep my seat or Cancel for free) already showing, when the change has not been reviewed yet.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B36  | Cloud thread (Claude Sonnet): open M32 from the inbox row and the push, through the route. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Recorded in full                          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Tue 22 Dec 2026 | B36 | Decided by Claude: the sheet marker of a notification (`notificationRoute`'s `sheet`) stays beside the route and is turned into the trip screen's `sheet=changes` parameter only by `openRoute`, used by the inbox row and the push; `parseLink` never yields it (it is unchanged); Expo Router's own linking would still pass a raw `sheet` query to the page until the link-listener step drops it. Known low: a remount of the trip page (a failed read, then Try again) asks once more while the route still carries `sheet=changes`. Design 05's "opens only the trip's page until B36" line (§5, M43) is outdated by this change. The trip page asks once, when it first shows: a trip with no change to review opens nothing and a later edit does not open it unasked. M40's wrap-up marker still opens the trip alone (B39). | apps/mobile/src/lib/notification-route.ts |
