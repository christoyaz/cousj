# b72-impact-app

B72's app part: M15b "Your impact" and the Profile row.

## CHANGELOG

### Added

- B72: "Your impact" on Profile and its page: rides, distance, CO₂ and fuel as estimates, the optional question about your trip without CoUSJ, and how it is calculated. Behind `features.pricing`.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B72  | Cloud thread (Claude Sonnet): M15b and Profile's "Your impact" row, test first, behind the flag. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B72-4 | Decided by Claude, M15b as built: the app reads `features.pricing` from its `app_settings` member row (05 §4.5) and calls `get_impact_summary()` only when it is on; off, there is no row and the route goes to the index. The third answer reads "Bus, van or service" (07 §8.3 bans "taxi"). The page says "estimates from each ride's distance", not "and car", and states today's factors (8.0 L/100 km, 2.348 kg per litre of petrol); B69 to B71 change that text with the figures. "How is this calculated?" opens in place. | Design 05 M15b   |
