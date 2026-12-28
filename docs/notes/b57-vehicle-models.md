# B57 — the car models are loaded (review-log X1-14)

A data migration written from `supabase/seed/vehicle_models.csv` (a test holds the two together), and the source line
ADEME's licence asks for, on About. Cars stay switched off.

## CHANGELOG

### Added

- The car models of the model picker, and the credit for their consumption figures on About (B57; cars still off).

## AI-USAGE

| Date            | Step | What                                                                   |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B57  | Cloud thread (Claude Sonnet, Opus review): the car-model load, credit. |

## decisions-log

| Date            | Id       | Decision                                                                                         | Why                                                                          |
| --------------- | -------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B57-load | The car models reach a database by a migration written from the seed file, not by a deploy step. | Every database gets them the same way, and the deploy script stays as it is. |
