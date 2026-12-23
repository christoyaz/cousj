# Known issues and accepted residual risks

> Sources: 09 §3.5 (bugs, severity and the known-issues register); 08 §18.4 (fix times), §25.5 (CVSS v4.0 bands). Feeds: SD chapter 16 and TD chapter 17 (09 §3.5, §9.2). Kept current by the step or fix PR that finds or accepts an item.

This register lists every open P2 and P3 issue and every accepted residual risk. A P0 stops the line until the next PR fixes it, and a P1 is fixed before the next gate (09 §3.5). Security findings use the CVSS v4.0 bands of 08 §25.5 and the fix times of 08 §18.4, and share this register.

| Severity | Definition (09 §3.5)                                                                                                                     | Rule                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| P0       | Data exposure, authorisation bypass, money error, crash on a core flow, data loss, or a demo-blocking bug                                | Stop the line: the next PR fixes it, with a regression test that fails first. No feature step starts while a P0 is open |
| P1       | A core flow wrong or unusable for some users (small screen, font scale, older Android, landscape), or a WCAG AA failure on a core screen | Fixed before the next gate                                                                                              |
| P2       | Degraded but workable; cosmetic on a core screen                                                                                         | Fixed in a fix round, or listed in the register                                                                         |
| P3       | Cosmetic elsewhere; nice to have                                                                                                         | Register                                                                                                                |

## Register

| Id  | Severity | Component | Evidence path | Fix PR or reason | Owner | Date |
| --- | -------- | --------- | ------------- | ---------------- | ----- | ---- |

The register has not been populated yet: it will be filled at the fix rounds. An empty table does not mean that no issue exists.
