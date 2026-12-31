# b71-request-price

`create_ride_request` takes the amount the app showed (`p_expected_price_minor`) and refuses a dearer one as
`price_changed`, with the new amount, so a passenger never asks at an amount they did not see. It answers the amount
kept. Nothing changes while cost sharing is off. The app's second tap comes with the screen's own pull request.

## CHANGELOG

### Fixed

- A seat request is no longer kept at a higher cost share than the one shown (switched off with cost sharing).

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B71  | Cloud thread (Claude Sonnet 5.6): the server checks the amount a rider saw. |
