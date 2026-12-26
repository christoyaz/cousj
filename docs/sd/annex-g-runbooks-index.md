# Annex G · Runbooks index

> Sources: 08 §24 (annexes); 09 §9.2 (DG chapter 15); 08 §17.2 (RB-03), §19.5 (RB-IR). Written at: B100 (the runbooks and the maintenance calendar), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

The runbooks and their status are indexed once, in [`docs/runbooks/README.md`](../runbooks/README.md). The security-relevant ones:

| Runbook                                                                                            | Purpose                                                             | State                                                                                                          |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [Staging host](../runbooks/staging-host.md)                                                        | host preparation, hardening, deploy key                             | written                                                                                                        |
| [Backups and restore drill](../runbooks/backups.md)                                                | encrypted nightly backup (7 daily, 4 weekly), monthly restore drill | written; one drill on the local stack recorded (`evidence/steps/b17/restore-drill-local.md`), none on the host |
| [Uptime probe](../runbooks/uptime-probe.md)                                                        | outside watchdog                                                    | written                                                                                                        |
| [Push credentials](../runbooks/push-credentials.md), [EAS keystores](../runbooks/eas-keystores.md) | app signing and push secrets                                        | written                                                                                                        |
| [Demo reset](../runbooks/demo-reset.md)                                                            | replace staging data with fictitious data                           | written                                                                                                        |
| [RB-03 (secret rotation)](../runbooks/rotation.md)                                                 | rotate and revoke                                                   | written, never run; per secret in DG [chapter 11](../dg/11-upgrades-patching-rotation.md)                      |
| [RB-IR (incident)](../runbooks/incident.md)                                                        | incident response                                                   | written, never walked; levers in DG [chapter 13](../dg/13-incident-response.md)                                |
| [Deletion requests](../runbooks/deletion-requests.md)                                              | erase on request                                                    | written; the administrator’s tool and the app screen are not built (B43)                                       |
| [RB-MFA-RESET](../runbooks/mfa-reset.md)                                                           | lost staff authenticator                                            | written; statements run on a local test stack, never on staging                                                |
| Maintenance calendar                                                                               | recurring tasks                                                     | DG [chapter 15](../dg/15-operations-and-maintenance.md)                                                        |

None of the runbooks written by B100 has been walked on staging.

TODO(docs): status at sign-off (B100, B106).
