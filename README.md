# CoUSJ

A closed carpool app for the USJ community (students, teachers and staff), built for the USJ student
competition. Members going to the same campus share rides: drivers offer the trips they already make,
passengers request a seat. It looks like a taxi app but works as a carpool: no driver is ever dispatched.

## Status

The core is built: sign-in (with Keycloak standing in for USJ's Microsoft sign-in), first run, publishing one-day
and weekly trips, search, seat requests, chat, notifications, the trip day with the driver's live position, reports
and blocks, and the web console. The extras are built only in part and stay behind switches. The staging server runs
fictitious data and is deployed from `main`; nothing runs in production at USJ.

Built means the code and its automated tests are on `main`, not that it has been seen on a phone. What is proven,
and what is not, is in [the overview](docs/td/01-overview.md#what-is-built-on-main),
[the known limitations](docs/td/17-limitations-and-roadmap.md) and [the gate records](docs/gates/README.md).

## Where to read

| To see                                      | Open                                                             |
| ------------------------------------------- | ---------------------------------------------------------------- |
| The reading guide to all documents (en, fr) | [`docs/README.md`](docs/README.md)                               |
| What the app is and how it is built         | [Technical documentation](docs/td/01-overview.md)                |
| How to install it                           | [Installation guide](docs/ig/README.md)                          |
| How to deploy and operate it                | [Deployment guide](docs/dg/README.md)                            |
| How to use it                               | [User guide](docs/ug/README.md)                                  |
| Every feature (functional specification)    | [`docs/fs/`](docs/fs/README.md)                                  |
| Administration and moderation               | [Administration guide](docs/ag/README.md)                        |
| The hand-over to USJ                        | [Handover plan](docs/handover/README.md)                         |
| Security and privacy                        | [Dossier](docs/sd/00-summary.md)                                 |
| The presentation and demonstration          | [`docs/presentation/`](docs/presentation/README.md)              |
| The brief's requirements and their evidence | [Coverage matrix](docs/generated/rcm.md)                         |
| What changed, and the steps                 | [`CHANGELOG.md`](CHANGELOG.md), [`docs/steps.md`](docs/steps.md) |

`pnpm docs:pdf` builds each document as a PDF in `dist/docs/` (it needs Docker).

## Repository layout

| Folder                 | What it holds                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `apps/mobile`          | The Expo (React Native) app for Android and iOS                                                     |
| `apps/console`         | The web console for moderators and administrators (React + Vite)                                    |
| `packages/`            | Shared code: configs, design tokens, i18n, schemas, the API client, networking, push, test fixtures |
| `supabase/`            | Database migrations, pgTAP tests, Edge Functions and seed data                                      |
| `infra/`               | Docker Compose, Keycloak, Caddy, the test firewall and the host scripts                             |
| `tools/`               | Node TypeScript scripts: the doctor, the checks, the generators, the map and routing builds         |
| `security/`            | Permission matrices, security-test coverage and scanner configs                                     |
| `e2e/`, `load/`        | The Maestro phone flows; the k6 load scripts                                                        |
| `docs/`, `design/`     | The documentation and the product design; the design sources                                        |
| `evidence/`            | Dated records of runs and reviews                                                                   |
| `www/`, `www-pending/` | The public web pages; pages not yet published                                                       |
| `patches/`             | pnpm patches of dependencies                                                                        |

## Getting started (Windows 11)

The full steps, Linux included, are in the [installation guide](docs/ig/README.md).

1. Node 24 LTS and Git for Windows. Enable pnpm through Corepack (`corepack enable pnpm`).
2. `pnpm install`. This also points Git at the hooks in `.githooks/`.
3. `pnpm setup:tools` installs the pinned command-line tools (osv-scanner, Deno) once per user, for every
   build folder; `pnpm dev:doctor` checks the tools.
4. For the backend: Docker in WSL2, then `pnpm dev:up` (the local Supabase stack and Keycloak) and `pnpm db:test`.

The quick check is `pnpm verify:fast`; the full local check is `pnpm verify` (it needs Docker). The main commands
and when to use them: `CONTRIBUTING.md`.

`pnpm mem` shows the PC's free memory and whether a heavy job fits (`pnpm mem -- --for verify`);
`pnpm dev:up:checked` asks it before it starts the stack. When it says memory is short and you know better,
`pnpm dev:up:checked --force` (or `COUSJ_MEMORY_CHECK=off`) starts the stack anyway.

## Licence

Apache License 2.0. See `LICENSE` and `NOTICE`.
