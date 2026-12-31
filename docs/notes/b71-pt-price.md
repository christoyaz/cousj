# b71-pt-price

The pricing rows of the attack register.

## CHANGELOG

### Added

- B71: live attack tests for prices (PT-PRICE-01 to 03, the amounts of PT-BOPLA-05).

## decisions-log

| Date            | Id         | Decision                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Mon 28 Dec 2026 | B71-ATK-01 | With prices on, the attack script's "Send a price with a seat request" case should expect `not_found` for the trip that does not exist, and the stored price unchanged by what the client sends. The check is left as it is until the flag goes on. | This note        |

## AI-USAGE

| Date            | Step | What Claude did                      |
| --------------- | ---- | ------------------------------------ |
| Mon 28 Dec 2026 | B71  | Live attack tests and register rows. |
