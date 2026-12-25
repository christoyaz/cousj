# First week for STI

> Sources: 09 §9.2 (Handover); TD chapter 16, « First week for STI »; DG chapter 15's maintenance calendar; `BUILD-STEPS.md` B113. Written at: B113.

**Draft, not approved.** For USJ's IT department (STI). Start at the docs index « Guide de lecture », [docs/README.md](../README.md). The guides are drafts and have not been proven on a fresh machine (B107, B108).

## Before day 1

- Name an owner and a backup: [to be filled in by STI].
- Get access to the repository, and a machine that meets [IG 01](../ig/01-prerequisites.md).
- For day 4, an empty test host ([DG 02](../dg/02-server-preparation.md)): [to be filled in by STI].

## The week

The day plan of [TD 16](../td/16-maintainability.md).

| Day | Do                                                                            | Read                                                                                                   |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | Install, start the local stack, run `pnpm verify:fast` and `pnpm db:test`     | [IG](../ig/README.md); [TD 01](../td/01-overview.md), [02](../td/02-architecture.md)                   |
| 2   | Run the app and the console locally; follow one ride through the code         | [TD 05](../td/05-domain-logic.md), [06](../td/06-api.md), [16](../td/16-maintainability.md)            |
| 3   | Read the security model and the known limits; go through the accounts         | [SD](../sd/README.md); [TD 17](../td/17-limitations-and-roadmap.md); [accounts](accounts-inventory.md) |
| 4   | Deploy to the empty test host; take a backup and restore it                   | [DG](../dg/README.md) 02 to 06a and 09                                                                 |
| 5   | Plan the Entra registration with USJ's directory team; take over the calendar | [DG 05](../dg/05-identity.md), [15](../dg/15-operations-and-maintenance.md); 01 §8.4.1                 |

At the handover, replace the identity provider, the domain and certificates, every secret, the backup destination and the alert recipients. Before go-live, follow the [go-live checklist](../dg/12-go-live-checklist.md). Read the [known-issues register](../sd/known-issues.md): it lists open items and is not exhaustive.

The [STI registration checklist](../design/01-architecture.md) is 01 §8.4.1 (copied in DG 05).

## Maintenance calendar (from DG chapter 15)

The full table, with what runs by itself, is in [DG 15](../dg/15-operations-and-maintenance.md). Change both together. Who does each row: [to be filled in by STI].

| When                             | What                                                                | State today                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Daily                            | Read the watchdog's alert, if any; check last night's `backup_ok`   | Built for staging                                                                                                                                                                 |
| Weekly                           | `restic check`; image vulnerability scan; disk use                  | Check and disk alert built; image scan not built                                                                                                                                  |
| Monthly                          | Restore drill; routing refresh; OS patching; audit-log review       | Drill on a timer; `route-data` builds the graph monthly but sends it only once `ROUTE_DATA_SEND` is on; audit page `/audit` in the console (no console sign-in run on a host yet) |
| Monthly, in the repository       | Image digests and Supabase compose, after a security release        | By hand, by pull request                                                                                                                                                          |
| Quarterly                        | Map tiles; dependency and stack upgrades                            | `map-data` builds and sends the tiles to staging monthly while `STAGING_DEPLOY` is on; how STI would run it is unverified                                                         |
| Yearly, before the academic year | Holidays and campuses; Expo SDK and store minimums                  | Campuses and holidays in the console (`/campuses`, `/calendar`)                                                                                                                   |
| At expiry                        | Entra client secret (6 to 12 months); certificates not auto-renewed | Rotation runbook written, never run                                                                                                                                               |
| On an event                      | Incident, lost authenticator, deletion request, failed job          | Runbooks written, most never run; account deletion built on the server only                                                                                                       |

Runbooks: [index](../runbooks/README.md). Written ones cover the staging host; STI adapts them for production. Security reports: [SECURITY.md](../../SECURITY.md).
