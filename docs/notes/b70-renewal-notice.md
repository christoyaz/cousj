# b70-renewal-notice

B70 part 2 (extra X3): a weekly seat that comes out dearer than the week before is free to cancel until departure and
its passenger is told. `features.pricing` stays off, so no amount differs and nothing is sent.

## CHANGELOG

### Added

- A passenger is told when a weekly seat's cost share goes up, and can cancel it free (switched off).

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B70  | Cloud thread (Claude Sonnet 5.6): the dearer-week notice on renewal, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                       | Recorded in full       |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Sat 26 Dec 2026 | B70 | Decided by Claude (technical): "the week before" is the standing seat's latest earlier departure with a kept amount, cancelled or not. A roster change can make a week dearer and is told like a table change. | 03 §3.6, x3-pricing §3 |
