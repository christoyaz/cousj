# inbox-trip-ctx

The inbox's trip notices name the driver, the trip and the time (demo walk A3, the inbox half of A2), and the
moderator's message and contest outcome are shown (moved here from notification-app-fixes).

The moderator's message is the row's second line, which the inbox cuts to one line in this pull request.
`step/b40-console-safety-2` has the change that shows the message in full.

Version 20261225332100 (given at its turn, after main's newest). Another draft that re-creates `private.emit` (`claude/alerts-push-rebuild`) must keep
this change, and whichever lands second copies the other's text.

Functions in the migration:

| Function                                    | Newest source                        | Own change                                                                                                            |
| ------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| private.emit                                | 20261217000500_b36_emit_push_key.sql | no block mute on trip.route_changed and request.auto_withdrawn; the notice's ctx goes through private.trip_notice_ctx |
| private.trip_notice_ctx                     | new, no earlier definition           | the whole function                                                                                                    |
| private.scrub_driver_name (and its trigger) | new, no earlier definition           | the whole function                                                                                                    |

## CHANGELOG

### Fixed

- B36: "Trip changed" and "Trip cancelled" name the driver, the trip and the time, a late cancellation shows the
  driver's reason, and other trip notices get their trip line; the inbox shows the moderator's message and which way
  a contest went.
- B36: a block between two passengers, or two drivers, no longer hides a moved pickup or a request closed
  automatically.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet 5.6): inbox trip notices filled by private.emit, pgTAP and Jest. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Recorded in full                                            |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude: `private.emit`, not each emitter, fills a trip event's missing campus, direction and departure from the trip, and on trip.edited, trip.route_changed and trip.cancelled the driver's full name (and trip.edited's old and new departure). A name kept in another member's notice is removed by a trigger when the driver's profile is deleted. The trigger is a deliberate backstop beside `svc.delete_account`'s own scrub, for any other delete of a profile. No `member_name` is stored yet. | `supabase/migrations/20261225332100_b36_inbox_trip_ctx.sql` |
| Thu 24 Dec 2026 | B36 | Decided by Claude: two new titles, "{driver} cancelled {day}'s trip" and "{driver} changed {day}'s route"; a late cancellation's reason (the driver's words, else the picked reason, never "Other") leads the second line. The contest titles say "Contest accepted" or "Contest not accepted", since both parties read them.                                                                                                                                                                                      | `apps/mobile/src/features/notifications/inbox-text.ts`      |
| Thu 24 Dec 2026 | B36 | Decided by Claude: `private.emit`'s block mute (03 §1.7 rule 3) skips `trip.route_changed` and `request.auto_withdrawn`, news about the recipient's own trip or request, whose actor may be a third member they blocked. Neither ctx nor push names the actor. Every other event stays muted.                                                                                                                                                                                                                      | `docs/design/03-domain-logic.md` §1.7                       |
