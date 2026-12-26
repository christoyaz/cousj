# b70-seat-columns

B70 part 2a (extra X3): a trip's price columns, `private.seat_price`, and the triggers that keep the price a
passenger was shown and the price locked at acceptance. `features.pricing` stays off.

## CHANGELOG

### Added

- Requests and bookings keep their seat price (switched off).

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B70  | Cloud thread (Claude Sonnet 5.6): the seat price kept on requests and bookings, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                   | Recorded in full       |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Sat 26 Dec 2026 | B70 | Decided by Claude (technical): `trips.peak_applied` is written by a trigger on the trip's time, pin and drive, so `publish_trip`, `update_trip` and the series job are not re-created for it. A weekly booking with no request locks the price of the day. | x3-pricing-impact §3.3 |
| Sat 26 Dec 2026 | B70 | Owed before `features.pricing` goes on: the export's requests and bookings carry the seat price figures (B71), and a pin edit writes the trip's base distance and drive (found in review; its own pull request).                                           | b70 review             |
