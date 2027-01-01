# Architecture walkthrough: script

> Sources: [TD 01](../td/01-overview.md), [02](../td/02-architecture.md), [16](../td/16-maintainability.md), [17](../td/17-limitations-and-roadmap.md); `BUILD-STEPS.md` B113. Written at: B113.

**Draft, not recorded, not timed.** The student records it (15 minutes, screen and voice), for USJ's IT department. Show only the repository, the local stack and invented data. Never open an `.env` file, a secrets page or a terminal that prints a key. Where `main` has moved, the code wins: check chapters 01 and 17 the day before recording.

| Time  | On screen                                         | What to say                                                                                                                                      | Read first                                      |
| ----- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| 0:00  | Title; the docs index                             | What CoUSJ is: a carpool for the USJ community. A passenger joins a trip a driver already makes; no driver is dispatched. Who this video is for. | [docs/README.md](../README.md), TD 01           |
| 1:00  | TD 01, the core loop                              | Sign in, publish, search, request, accept, chat, trip day, arrival, contest window.                                                              | TD 01                                           |
| 2:30  | TD 02, the component diagram                      | The app, the staff console, the edge server, the sign-in service, the database, the functions, the route server and map files.                   | TD 02                                           |
| 4:30  | `apps/` and `packages/`                           | Where code lives: screens in `src/features`, routes only re-export, shared schemas and the API client.                                           | TD 16                                           |
| 6:00  | One migration and its pgTAP test                  | No client writes a table. A change of state is a database function that checks the caller. Row-level security on every table.                    | TD 16, [CONTRIBUTING.md](../../CONTRIBUTING.md) |
| 7:30  | `security/rls-matrix.yaml`, one generated test    | Permissions are written as a matrix and turned into tests.                                                                                       | [SD](../sd/README.md)                           |
| 8:30  | `/campuses` and `/rules` in the console, or TD 16 | Campuses, holidays and rules are data, not code. Extras sit behind switches that are off.                                                        | TD 16                                           |
| 9:30  | `.github/workflows/`, `infra/`                    | What CI checks, how the test server is deployed, backups, the health probe. There is no production server.                                       | [DG](../dg/README.md)                           |
| 11:00 | TD 17                                             | What is not finished or not proven: USJ's real sign-in, production, iPhone, load, the items of the table. Say them plainly.                      | TD 17                                           |
| 13:00 | [First week for STI](first-week-for-sti.md)       | What STI replaces: identity provider, domain, certificates, secrets, backup target, alert recipients. The first five days.                       | this folder                                     |
| 14:30 | [Handover plan](handover-plan.md)                 | The sessions to book and where to ask questions. End.                                                                                            | this folder                                     |

After recording: store the video with the evidence archive, add its SHA-256 to [`evidence/index.md`](../../evidence/index.md), and put its link in the [handover README](README.md).
