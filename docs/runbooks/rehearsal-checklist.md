# Rehearsal checklist: rebuild a host from the guide (B108)

**Purpose.** Prove the deployment guide on a fresh Ubuntu 24.04 VM that is not the staging host. Tick each line as you go. **Trigger:** once before the final guide; again after a large change to the scripts. **Never run yet.**

Rules: fictitious data only. Write no password, token or real name in the record. When the guide and the screen differ, write down the line and what you saw; do not fix it from memory.

Record: date ______ · commit (40 characters) ______ · VM size ______ · start time ______

## Steps

| Done | Step                                                                                               | Chapter                                                                               | Passes when                                                          | Minutes |
| ---- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------- |
| [ ]  | New VM; ports 22, 80 and 443 only                                                                  | [DG 02](../dg/02-server-preparation.md)                                               | The provider firewall shows only those three                         |         |
| [ ]  | Names for `api`, `console`, `idp`, `tiles` and `www` point to the VM                               | [DG 04](../dg/04-tls.md)                                                              | Each name resolves to the VM                                         |         |
| [ ]  | Get the code, run the bootstrap                                                                    | DG 02                                                                                 | `admin` signs in from a second terminal                              |         |
| [ ]  | Environment file                                                                                   | [DG 03](../dg/03-secrets-and-configuration.md)                                        | `preflight: OK`                                                      |         |
| [ ]  | First deployment                                                                                   | [DG 06a](../dg/06a-first-deployment.md)                                               | `smoke: OK` and `deployed <commit>`                                  |         |
| [ ]  | Host audit                                                                                         | DG 06a                                                                                | `host-audit: OK`                                                     |         |
| [ ]  | Scheduled jobs and timers                                                                          | DG 06a                                                                                | Every job is `active`; the timers are listed                         |         |
| [ ]  | First administrator                                                                                | DG 06a                                                                                | The console shows its pages after the second sign-in                 |         |
| [ ]  | Map files, graph and the three map settings                                                        | DG 06a                                                                                | 206 on the map file; `osrm: true`; a phone draws the map (see below) |         |
| [ ]  | Support address set in App settings                                                                | DG 06a                                                                                | The app's Help page shows "Contact support" (see below)              |         |
| [ ]  | First backup                                                                                       | [DG 09](../dg/09-backups-and-restore.md)                                              | The snapshot is listed                                               |         |
| [ ]  | A second release from a commit that changes the console, then `console-rollback` and forward again | [DG 06b](../dg/06b-routine-release.md), [DG 07](../dg/07-console-and-static-pages.md) | Both console versions load                                           |         |
| [ ]  | Restore the backup into a fresh project                                                            | DG 09, [backups runbook](backups.md)                                                  | `smoke: OK` on the restored data                                     |         |

The legal-text step of DG 06a is for production only (the guard skips it elsewhere); the rehearsal runs with `APP_ENV=staging`, so the demo texts appear by themselves.

**Phone checks.** The app's server address is fixed when it is built, so the usual staging app talks to the staging host, not to this VM. Use a build made for this VM's address. Without one, read the saved settings back from the VM (`get_public_config()` with the publishable key) and leave the phone part unticked.

## After

- [ ] Total time ______ (the design's restore target on staging is 2 hours, an unmeasured target).
- [ ] Each wrong or missing line of the guide is written down with what was seen.
- [ ] The record goes in `evidence/`, without host addresses, keys or names.
- [ ] Delete the VM.

## Rollback

None: the rehearsal VM is thrown away. Nothing here touches the staging host.
