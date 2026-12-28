# b96-card-removal

B96 (X7): the offline trip card follows what a trip's page says, without waiting for the next read of My trips
(`features.offline_card` stays off).

Still so: a cancel or block the member has not seen on any page or on My trips stays on the card while the phone is
offline; a My trips read already under way when the page answers can put a cancelled ride back until the next
read; and a flag switched off removes saved cards only at the next read of My trips.

## CHANGELOG

### Changed

- B96: a ride that a trip's page shows as off leaves the offline trip card at once.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B96  | Cloud thread (Claude Sonnet): the offline card takes a trip page's news at once. |
