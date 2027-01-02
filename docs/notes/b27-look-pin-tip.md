## CHANGELOG

### Changed

- The pin picker shows the privacy tip in full above the place when the sheet opens, the first three times, where the screen has room for it.

## AI-USAGE

| Date           | Step | What was done                                                                  |
| -------------- | ---- | ------------------------------------------------------------------------------ |
| Sat 2 Jan 2027 | B27  | Pin picker: the first-time privacy tip at the opening height, as drawn (1418). |

## decisions-log

| Date           | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full |
| -------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 2 Jan 2027 | B27 | Claude: the open privacy tip moves from under "Use my location" into the pin sheet's peek, above the place (S0-92 and the M17 board); "Use my location" stays first of the tools. While it is there the map ends at the sheet's top so the pin is not behind it. Below 740 dp of screen height or above the standard text size the tip stays among the tools, as before: in the peek it would cover the Back button and the location explainer. Accepted: with the tip open, peek and half are nearly the same height. | this row         |
