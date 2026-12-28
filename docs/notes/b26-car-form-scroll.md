# b26-car-form-scroll

Found while checking for the "Where to?" fault (28 Dec): the car form holds up to 20 model results and then the form
in one scroll view, so picking a late result could open the form past the chosen model. Each step now has its own
scroll view. From the code; not seen on a run or a phone.

## CHANGELOG

### Fixed

- B26: the car form opens at the top after a model is picked.

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B26  | Cloud thread (Claude Sonnet): the car form no longer keeps the list's position. |
