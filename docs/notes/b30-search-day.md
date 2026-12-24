# b30-search-day

Android run 51509266795 (home-01): the search answered with the driver's "Trips can be published up to 7 days ahead". The picker opened at the current minute, so the time shown was already past; `b30-screen-faults` opens it 5 minutes ahead and words a past time. This piece covers the other side of the horizon.

Notes as built:

- A passenger's search and Post my request word the horizon refusal as "Choose a time within the next 7 days." (`find.error.tooFar`).
- M16 (Offer a ride) says on the field when a one-off's time on the last day is past 7 × 24 h, instead of leaving Publish to be refused; a weekly trip has no such limit. Before the 05:00 window opens it says the day is too far ahead.
- The day chips stay today and the 7 days after it, as 05 M22 and M16 give them: only the last day's later times are too far.

## CHANGELOG

### Fixed

- B30, B28: a passenger is no longer shown the driver's publishing sentence, and Offer a ride says at once when the last day's time is too far ahead.

## AI-USAGE

| Date            | Step | What was done                                                                                                    |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B30  | Cloud thread (Claude Sonnet): traced the refused search from the Android run and fixed the far end, tests first. |
