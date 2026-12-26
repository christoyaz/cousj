# Annex · Configuration reference and runbook index

> Sources: the configuration reference (CR), generated into `docs/generated/config-reference.md` by `tools/docs/config.ts` (09 §9.2–§9.3); the [runbook index](../runbooks/README.md); chapters 01, 03, 05 and 15. Written at: the CR from B01 (`config.ts` v1) and B16 (the GUCs, compose profiles and Caddyfile variables), current at B108; the runbook index at B52, B100 and B108.

## A. The configuration reference (CR)

The CR is a generated file: [`docs/generated/config-reference.md`](../generated/config-reference.md). **Never edit it by hand.** It is rebuilt from its sources by `pnpm docs:gen`, and the repository's checks refuse a pull request in which the file and its sources disagree (design 09 §9.4).

**What it holds today.** Besides the database settings `deploy.sh` sets, the compose profiles with their services, the Caddyfile variables and the EAS build profiles, it has one table per committed `.env.example` file: every variable name, with the comment written above it in that file. These files are the list of every name any program of the project reads; a check (`env:check`) fails if code reads a name that is not listed. The five files are:

| File                              | Read by                                                       |
| --------------------------------- | ------------------------------------------------------------- |
| `infra/compose/.env.example`      | the stack on the host: Supabase, Caddy, Keycloak (chapter 03) |
| `supabase/functions/.env.example` | the Edge Functions (notifications, `ops-health`, quotes)      |
| `infra/watchdog/.env.example`     | the watchdog probe on GitHub (chapter 10)                     |
| `apps/console/.env.example`       | the console's build (chapter 07)                              |
| `apps/mobile/.env.example`        | the mobile app's build (chapter 08)                           |

**What it never holds.** A value. Values live in the host's root-only file `/opt/cousj/.env`, in the password manager and in the CI secrets (chapter 03). The names that the person at the host types by hand are listed in chapter 03.

**What it does not hold yet: NOT BUILT.** The design (09 §9.3) also wants the CR to list the `app_settings` defaults and public keys, the `features.*` defaults by phase, the EAS identifiers, and, for each entry, who changes it, how, and its rotation runbook. Until the generator reads them, they are in these places:

| What                                   | Where to read it today                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The public settings and their defaults | The settings registry in the database migrations (`supabase/migrations/…_b03b_settings_helpers.sql`, `…_b11b_private_helpers.sql`) and the generated settings reference when it exists (`docs/generated/README.md`); a value is changed on the console's App settings page (B45), and no console sign-in has been run on a host yet (chapter 06c) |
| The feature flags                      | `docs/features.yaml` and the settings registry                                                                                                                                                                                                                                                                                                    |
| The EAS identifiers                    | Design 05 §18, `apps/mobile/app.config.ts` and chapter 08                                                                                                                                                                                                                                                                                         |
| Who changes an entry and rotates it    | Chapters 03 and 05; the [runbook index](../runbooks/README.md)                                                                                                                                                                                                                                                                                    |

The Realtime limits that `deploy.sh` applies from `infra/realtime/tenant.json` are not database settings and are not in the CR (chapters 01 and 05).

## B. The runbook index

The index is a single file, maintained with the runbooks: [`docs/runbooks/README.md`](../runbooks/README.md). It lists every runbook of the design with its purpose, trigger, sources and state, and the maintenance calendar. It is not copied here, so that the two cannot disagree.

The state at this draft's date, summarised (chapter 15 has the detail):

| State                              | Runbooks                                                                                                                                                                                                                                                                                     |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Written (for staging)              | [Staging host](../runbooks/staging-host.md), [Push credentials](../runbooks/push-credentials.md), [EAS keystores](../runbooks/eas-keystores.md), [Backups and restore](../runbooks/backups.md), [The staging watchdog](../runbooks/uptime-probe.md), [Demo reset](../runbooks/demo-reset.md) |
| Covered by a chapter of this guide | Rollback (06c), identity setup (05)                                                                                                                                                                                                                                                          |
| Written by B100, most never run    | RB-03, RB-IR, RB-MFA-RESET, deletion requests, RB-OSRM-REFRESH, RB-TILES-REFRESH, RB-PATCH, RB-UPGRADE-STACK, RB-UPGRADE-APP, RB-CERT, RB-CALENDAR, RB-JOBS, RB-DISK, RB-SCALE-OUT, RB-AUTH-RELINK; `release.md` is still planned                                                            |

A runbook has five parts (design 09 §3.6): purpose, trigger, steps, verification, rollback. A new operational procedure gets its runbook, its row in the index and, if it recurs, its row in the maintenance calendar (chapter 15), in the same pull request (design 09 §3.6).
