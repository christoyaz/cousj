# b38c-late-privacy

B38c part 4 (the student's decision of Tue 22 Dec 2026): the driver's reason and note of a late-arrival contest are
read by the driver and by staff only. Migration `20261222150000_b38c_late_contest_privacy.sql` re-creates
`disputes_select` with `subject <> 'late_arrival'` on the trip-participant arm, so a seated passenger reads no row of
a late-arrival contest (before, the whole row, the reason and the note were readable: the review of #649 had
flagged it). The server still gives the passengers the mark's status (contested, then its result) through
`get_trip_wrap_up` (`late.mark_status`, no text); the app does not show that status to a passenger yet (the passenger's
wrap-up line reads "{{n}} min after the promise" whatever the status), which is a separate piece. Staff read through `admin_get_dispute`, the driver through the table
as the opener; both unchanged. Every other trip-level contest keeps the arm (the system-opened ones carry no member
text). `private.export_disputes` follows the policy, so a passenger's data export holds no late-arrival contest; the
driver's export keeps it with the note. The contest sheet's line before the note now reads "Only you and the
moderators can read what you write here." (it said the passengers could). 02 §6.8.2 (policy text and SQL), 05's
sheet notes and the data inventory's `visible_to` rows for `public.disputes` say the same.

Known limits: when X6 adds money held for the passengers of a late trip, they will need a status-only way to see
"under review" (an RPC, not the table); this part gives them none because nothing is held for them yet.

## CHANGELOG

### Changed

- B38c: a late-arrival contest's reason and note can no longer be read by the trip's passengers (database policy and
  the member's export); the server still returns the mark's status to them. The contest sheet says only the driver and the moderators
  read the note.

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): the policy, the export and the sheet's line for the late-contest text rule. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full   |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Tue 22 Dec 2026 | B38c | Decided by the student (via the Manager, Tue 22 Dec 2026): the driver's contest text of a late arrival is hidden from the passengers at the database level; only the driver and staff read it, the passengers keep the mark's status and result. Carried out by Claude (technical): the trip-participant arm of `disputes_select` excludes `late_arrival` (a column cannot be hidden per row), the data export follows, 02 §6.8.2 and 05 are corrected in the same change. | 02 §6.8.2, 05 §M40 |
