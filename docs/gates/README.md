# Gate records

> Sources: 09 §2.4 (naming), §4.8 (R4, the gate level of the regression suite), §7.1 and §7.4 (tags and the release checklist), §9.5 (supporting records), §10.2 (anchors, gates and the stop rules); `BUILD-STEPS.md` B98. Written at: each gate step.

One record per gate, `docs/gates/<gate>.md` (for example `docs/gates/G-Q.md`). Each record holds the gate's checklist, the evidence links and the student's decision (09 §9.5). A gate passes when its record shows every line green, or accepted with a reason (R4, 09 §4.8): R1–R3, the T-full matrix, MobSF on the release-candidate APK, testssl, the attack script, the TalkBack pass on core screens, zero quarantined flows and the campus sweep. A green gate record is the first item of the release checklist (09 §7.4). At each mini-gate the record also shows the remaining-work note (stop rule 3, 09 §10.2), which is informational.

| Gate                  | Step                              | Pass rule (09 §10.2)                                                                                             | Tag                  | Record                                                  |
| --------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------- |
| UD-READY              | inside B00                        | 07 §12.6, signed by the student before B05b (S0-145; "B05" there reads "B05b" since S0-164, Tue 10 Nov 2026)     | —                    | `docs/decisions-log.md` (09 §9.5; `BUILD-STEPS.md` B05) |
| G-F foundations       | B22                               | the card's checks                                                                                                | `v0.1.0`             | its `<gate>.md`                                         |
| G-C core complete     | B48                               | the card's checks                                                                                                | `v0.2.0`             | its `<gate>.md`                                         |
| G-Q core quality gate | B55                               | _"If we stopped here, could we submit and do well?"_ answered yes by the student; no extra starts before it      | `v0.3.0`             | `G-Q.md`                                                |
| G-X1 … G-X7           | B60, B67, B73, B77, B80, B88, B97 | the extra's checks, the core suite still green, its flag ON in staging (G-X2: `traffic.provider` set in staging) | `v0.4.0` … `v0.10.0` | one `<gate>.md` each                                    |
| Feature freeze        | B98                               | which extras shipped and which did not, the Phase 5 steps left; signed                                           | —                    | `feature-freeze.md`                                     |
| G-FREEZE              | B110                              | only P0 fixes after it, each with a written reason                                                               | `v1.0.0-rc.1`        | its `<gate>.md`                                         |
| G-SUBMIT              | B114                              | the package sent                                                                                                 | `v1.0.0`             | its `<gate>.md`                                         |

Tags are created by the student (09 §7.1). No gate has passed yet: the first is G-F at B22. [G-Q.md](G-Q.md) is a draft for B55, [G-X1.md](G-X1.md) for B60, [G-X3.md](G-X3.md) for B73, [G-X4.md](G-X4.md) for B77,
[G-X5.md](G-X5.md) for B80, [G-X6.md](G-X6.md) for B88 and [G-X7.md](G-X7.md) for B97.
