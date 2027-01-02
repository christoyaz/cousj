# b05b-trip-maps

Left from find-16: the "My location" button on these maps. It needs the location explainer, the refused and
services-off messages and their places on four pages, which is more than a look fix. Still to see on an Android
phone: that the app's own camera moves are not reported as the member's, which would stop the reframing.

## CHANGELOG

### Fixed

- The route on a trip or results map is framed above the sheet, and those maps have zoom and whole-route buttons (issue 1418, publish-pin-7, find-16).

## AI-USAGE

| Date            | Step | What Claude did                                                           |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Fri 01 Jan 2027 | B05b | Reframes the route once the sheet is measured; map buttons, tests first.  |
| Sat 02 Jan 2027 | B05b | Frames the driver's trip-day map too, and follows a sheet raised to half. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 02 Jan 2027 | B05b | Manager, List I of issue 1418: a sheet raised to half moves the map so the route stays above it. Before, only the closed sheet did. A full sheet and a map the member moved are still left as they are. | This note        |
