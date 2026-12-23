# Accounts inventory

> Sources: 09 §9.2 (Handover), §9.5; 08 §17.1, §17.2; 01 §6.3; ADR 0017, ADR 0021; `docs/runbooks/`; `.github/workflows/`; APP-CONCEPT §2. Written at: B113 (complete); each account is added when it is created.

**Draft, not approved.** Every project account, its purpose and its transfer path. **No secrets here:** no password, key, token, recovery code, login or e-mail address (08 §17.2). Secret names and holders are in 01 §6.3 and 08 §17.1.

**Proposed rule:** STI does not take over the student's accounts. STI creates its own under USJ, generates new secrets, and the student then closes or deletes the old ones (01 §6.3: nothing from staging is reused). The repository is the one item that could move as it is.

"Owner now" is the student for every account that exists. 08 §17.2 asks for the student's USJ address and 2FA, except where noted. Whether that is true of each account: [to be filled in by the student].

| Account or service          | Purpose and state in this branch                                                                                                                                          | Transfer path (proposed)                                                                    | To fill in                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| GitHub                      | The public repository, its CI, and the environments `staging`, `staging-probe` and `ios-lane` with their secrets (`.github/workflows/`)                                   | Move the repository or copy it to a USJ organisation; set new secrets and variables         | [to be filled in by STI: move or copy]            |
| GitHub App `cousj-lander`   | Merges pull requests for the project's own process (`land.yml`)                                                                                                           | Do not transfer: remove the app and the workflow, or replace with STI's merge rule          | [to be filled in by STI]                          |
| Expo (organisation `cousj`) | EAS builds, Android keystores, push credentials and environment variables (`eas-keystores.md`, `push-credentials.md`)                                                     | USJ's own Expo organisation; production keystore made there, never by the project (01 §7.3) | [to be filled in by STI]                          |
| Firebase `cousj-nonprod`    | Push (FCM) for the development and staging Android apps (01 §10.3). A Google account; 08 §17.2 does not list it                                                           | USJ's own Firebase project for production; delete `cousj-nonprod` after the handover        | [to be filled in by the student: account and 2FA] |
| Codemagic                   | iOS simulator lane (B06). Set up 15 Dec 2026; no run recorded (`docs/steps-status.yaml`)                                                                                  | Optional for STI: own account and token, or drop the lane                                   | [to be filled in by STI: keep or drop]            |
| Google Cloud (free trial)   | The staging host (ADR 0017). Credit ends 28 Feb 2027; the trial is never upgraded (`staging-host.md`)                                                                     | Not transferred: STI builds its own host (DG 02 to 06a)                                     | [to be filled in by the student: shutdown date]   |
| Oracle Cloud                | Preferred long-term free staging host in ADR 0017; the sign-up had not gone through at that date                                                                          | Not transferred                                                                             | [to be filled in by the student: exists or not]   |
| Azure for Students          | One off-site copy of the encrypted staging backups (ADR 0021, `backups.md`). Personal account per 08 §17.2; see also the decisions log, 17 Dec 2026 (AT-1), which differs | Not transferred: STI uses its own backup target; delete the container and token             | [to be filled in by the student: created or not]  |
| DuckDNS                     | The free staging hostname. Signed in through the project GitHub account (01 §5.4.1)                                                                                       | Not transferred: production uses USJ's DNS                                                  | [to be filled in by the student: release date]    |
| Keycloak admin              | The staging identity provider with fictitious users; a service on the staging host, not an outside account                                                                | None: production has no Keycloak (01 §6.3)                                                  | —                                                 |
| Supabase (supabase.com)     | Listed by 08 §17.2. The stack in this branch is self-hosted (ADR 0017), and no workflow uses a hosted project                                                             | Close if unused                                                                             | [to be filled in by the student: exists or not]   |
| Entra test directory        | Planned by 01 §8.3; **not used** (AT-1 dropped 15 Dec 2026; Keycloak stands in)                                                                                           | None                                                                                        | —                                                 |
| Tailscale                   | Only for a host behind Tailscale Funnel (01 §5.4.1); the current staging host does not need it                                                                            | None                                                                                        | [to be filled in by the student: exists or not]   |

## What STI creates for production

None of these belongs to the project today.

| Item                                                               | Source           | Who                      |
| ------------------------------------------------------------------ | ---------------- | ------------------------ |
| App registration and client secret in USJ's Microsoft directory    | 01 §8.4.1; DG 05 | [to be filled in by STI] |
| Production host, DNS names, certificates and backup target         | DG 02, 04, 09    | [to be filled in by STI] |
| Expo organisation, Firebase project and push credentials           | 01 §6.3; DG 08   | [to be filled in by STI] |
| Google Play and Apple developer accounts for `lb.edu.usj.cousj`    | 01 §7.3; DG 08   | [to be filled in by STI] |
| Map traffic token, only if live traffic is wanted (off by default) | 01 §9.2          | [to be filled in by STI] |
