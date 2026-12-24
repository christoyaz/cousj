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
| RB-03 (secret rotation)                                                                            | rotate and revoke                                                   | **planned** (B100); draft in DG [chapter 11](../dg/11-upgrades-patching-rotation.md)                           |
| RB-IR (incident)                                                                                   | incident response                                                   | **planned** (B100); draft in DG [chapter 13](../dg/13-incident-response.md)                                    |
| Deletion requests                                                                                  | erase on request                                                    | **planned** (B100); account deletion is built in the database, with no screen (B43; behaviour decided 23 Dec)  |
| RB-MFA-RESET                                                                                       | lost staff authenticator                                            | **planned** (B100)                                                                                             |
| Maintenance calendar                                                                               | recurring tasks                                                     | DG [chapter 15](../dg/15-operations-and-maintenance.md)                                                        |

No planned runbook has been walked.

TODO(docs): status at sign-off (B100, B106).
