# b46-console-close

The last browser and database checks of the console steps: the Campuses list (design 06 §9.7, §13.3) and the
Overview's per-campus report counts (§9.2 Acceptance). Closes B41, B42 and B46.

## CHANGELOG

### Added

- B44: a console end-to-end spec for the Campuses list: every campus in the server's order with its counts, no coordinate drawn, and a refused read.
- B46: a pgTAP check that the Overview's per-campus report counts add up to the reports that have a trip.

## AI-USAGE

| Date            | Step | What was done                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B46  | Cloud thread (Claude Sonnet): `campuses.spec` and its stand-in, one pgTAP assertion, B41, B42 and B46 closed. |

## steps-status

```yaml
steps:
  B41:
    status: done
    notes: 'staff list, role grant and revoke with the step-up setting, the Staff and Users pages, their browser specs'
  B42:
    status: done
    notes: 'contest RPCs, the C04 list, detail and decision panel, their browser spec'
  B46:
    status: done
    notes: 'admin_overview, the Overview page, the sidebar links and queue badges, browser and count checks; the X tiles come with their steps'
```
