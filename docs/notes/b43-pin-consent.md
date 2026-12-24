# b43-pin-consent

A withdrawn pin-location consent stays withdrawn until the member gives it again (B43).

Owed at the next phone session (not run on a device yet): withdraw "Location for pins" on the Consents page, open a pin
map, press "Use my location": the question is asked again, and no position shows before "Agree".

## CHANGELOG

### Fixed

- B43: after "Location for pins" is withdrawn, the pin map and Home no longer read the phone's position, and "Use my location" asks again in the app before anything is read or recorded.

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): a withdrawn `location_pin` consent is now honoured by the pin map and Home. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B43 | Decided by Claude: the app reads the caller's consents before it reads the position. Withdrawn: the pin map asks for nothing and draws no dot, "Use my location" opens a sheet and the position is read only after the grant is recorded, and Home draws no dot. A consent that cannot be read counts as not given until a read succeeds. | This note        |
| Thu 24 Dec 2026 | B43 | Decided by the student: the wording of the question asked after a withdrawal (`pin.consent.again.*`) is approved as written.                                                                                                                                                                                                              | This note        |
