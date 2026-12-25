# 03 · Threat model

> Sources: 08 §24 (chapter 3); 08 §4. Written at: B51 (core), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Method

STRIDE per component and abuse cases, from [design 08 §4](../design/08-security-privacy.md), re-checked against main. STRIDE letters: **S**poofing, **T**ampering, **R**epudiation, **I**nformation disclosure, **D**enial of service, **E**levation of privilege.

## Assets, most sensitive first

1. Where members start, stop and are picked up, and their weekly pattern.
2. A driver's live position during a trip.
3. Messages and request notes.
4. Identity: name, faculty, e-mail, identity-provider identifiers.
5. Reports, disputes, reliability records and moderation actions.
6. Sessions, tokens and server secrets.
7. The audit log.

Wallet balances, vehicle plates and fuel prices are assets of extras that are not built.

## Actors assumed

A curious member; a harasser or stalker who is a member; a member who automates searches; two members acting together; an outsider (other tenant, guest, look-alike domain); a leaver whose session is still alive; a thief of an unlocked phone; a curious or compromised staff member; a supply-chain attacker; and our own mistakes.

## STRIDE summary

| Component              | Main threats                                       | Mitigation on main                                                                                   |
| ---------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Sign-in (S, E)         | Outsider account, code interception, account merge | Tenant, guest and domain checks in both hooks; PKCE; one identity per account                        |
| Data API (I, E, T)     | Reading others' records, writing fields directly   | RLS on the tables; no client writes; functions take explicit arguments and the caller from the token |
| Data API (I, D)        | Collecting pins by searching; flooding             | Scoped searches with at most 20 results; per-user limits; per-IP limits at the edge                  |
| Database functions (E) | Callable by the anonymous role; unsafe search path | Grants revoked and `search_path` empty, both tested                                                  |
| Realtime (I)           | Listening to another chat, trip or live topic      | Private channels only; one policy per topic type; a new live topic when the roster changes           |
| Edge Functions (S)     | Missing caller check                               | Each function checks its caller; internal calls carry a time-limited HMAC                            |
| Jobs (T)               | Stale or partial changes                           | Rows locked and re-checked; the clock passed as a parameter                                          |
| Push (I)               | Text on the lock screen                            | Generic text and identifiers only                                                                    |
| Console (S, T, R)      | Stolen staff account, script injection, denial     | Live role and recent sign-in on each call, MFA required by the server, CSP, audit log                |
| Device (I, T)          | Stolen phone, modified app                         | Encrypted session, no Android backup; the server trusts nothing from the app                         |
| Build (T, I)           | Poisoned dependency, committed secret              | Pinned versions, scanners and secret scanning in CI                                                  |

## Abuse cases

| ID                    | Abuse                                                    | What is built                                                                                                                                                                                                                                                                  | Not built or open                                                                                          |
| --------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| AC-01                 | Working out where someone lives                          | Signed-in members only; stops shown as areas without names before acceptance; no past trips; blocks                                                                                                                                                                            | Coordinates are not coarsened after 30 days; the departure pin is shown exactly                            |
| AC-02                 | Bulk collection by automated search                      | Scoped search, 20 results, 10-minute and daily limits                                                                                                                                                                                                                          | No daily volume flag for moderators                                                                        |
| AC-03                 | Following one person's commute                           | Block, report, sanctions                                                                                                                                                                                                                                                       | A signed-in member who finds the trip in search sees the weekdays it repeats                               |
| AC-04                 | Unwanted contact through requests                        | Daily and pending caps, note length, block and report                                                                                                                                                                                                                          |                                                                                                            |
| AC-05                 | Spam invites or requests                                 | Caps and expiry jobs                                                                                                                                                                                                                                                           |                                                                                                            |
| AC-06                 | Chat harassment                                          | Chat only after acceptance; read-only later; deleted 30 days after the trip unless a report or contest holds it; block; report with a frozen copy; staff can remove a reported conversation's message; message limits; word list; a tip when a draft looks like a phone number | The word list ships empty                                                                                  |
| AC-07                 | Outsider or impersonation                                | Membership checks; name taken from the identity provider                                                                                                                                                                                                                       |                                                                                                            |
| AC-08                 | Account takeover                                         | System-browser sign-in, 1-hour tokens, encrypted storage                                                                                                                                                                                                                       | No "sign out everywhere"; MFA for members is the identity provider's policy                                |
| AC-09, AC-10          | Watching the driver after the trip or after cancellation | Stop rules, hard time cap, new topic on roster change, policy re-check on join                                                                                                                                                                                                 | An already open channel relies on the topic change; no device run                                          |
| AC-11, AC-12          | Unfair no-show claims                                    | Absent mark, contest, moderator resolution                                                                                                                                                                                                                                     | Money consequences belong to the unbuilt wallet                                                            |
| AC-13                 | Gaming arrival times                                     | Geofence or driver tap, contest, moderator decision                                                                                                                                                                                                                            | Location evidence can be faked on a modified phone                                                         |
| AC-14                 | Retaliatory reports                                      | Human review                                                                                                                                                                                                                                                                   | Ratings are not built                                                                                      |
| AC-15 to AC-19, AC-21 | Price, wallet and fuel-price abuse                       | None needed yet                                                                                                                                                                                                                                                                | Pricing and wallet are not built                                                                           |
| AC-20                 | Staff abuse                                              | Report evidence, and the report's own conversation with a reason, an audit row and a limit of 20 an hour; no live position for staff; audit log; console sign-out after 15 minutes idle and after 8 hours (`SessionTimers.tsx`, component tests)                               | Sign-in from a browser runs on a local stack and in CI against a throwaway one (`apps/console/e2e-stack/`) |
| AC-22                 | Ban evasion by deleting the account                      | A keyed hash of the banned identity is stored; the sign-up and token hooks refuse it a new account (`supabase/tests/hooks/`, `tools/keycloak/hooks.int.test.ts`)                                                                                                               | A ban ends the member's sessions; an access token already issued lives up to an hour                       |
| AC-23                 | Leaver keeps access                                      | 30-day session limit                                                                                                                                                                                                                                                           | Staff cannot end a member's sessions                                                                       |
| AC-24                 | Under-18 user                                            | 18+ attestation before any feature                                                                                                                                                                                                                                             | Self-declared only                                                                                         |
| AC-25                 | Phishing links in chat                                   | Messages are shown as text                                                                                                                                                                                                                                                     |                                                                                                            |
| AC-26                 | Blocking to cancel for free                              | Block cancellations are system cancellations and are logged                                                                                                                                                                                                                    | No console view of repeated patterns                                                                       |
| AC-27                 | Personal data in logs                                    | Masked addresses and no query strings or credentials in Caddy logs                                                                                                                                                                                                             | No log search on the deployed host                                                                         |
| AC-28                 | Heavy requests                                           | Quote and search limits                                                                                                                                                                                                                                                        |                                                                                                            |
| AC-29                 | Use as a paid taxi                                       | No function sends a driver to a passenger; one end is a campus                                                                                                                                                                                                                 | Cost-share price and its cap are not built                                                                 |

## Residual risks

| ID   | Risk                                                              | Why accepted                                                       |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| RR-1 | A member who searches normally sees departure pins and stop areas | Needed for the product; limited to members, with limits and blocks |
| RR-2 | Location evidence comes from the driver's phone and can be faked  | No free, reliable attestation; a person decides disputes           |
| RR-3 | A passenger can screenshot the live position                      | Blocking screenshots harms accessibility                           |
| RR-4 | A minor can lie on the 18+ statement                              | A date of birth would be more data than needed                     |
| RR-6 | The Entra client secret is long-lived                             | Required by the provider integration; rotation belongs to STI      |
| RR-7 | No certificate pinning or root detection                          | [Chapter 2](02-standards-and-levels.md)                            |
| RR-8 | Over-the-air update signing is a paid feature                     | Over-the-air updates are off                                       |

RR-5 and RR-9 were withdrawn in the design. The items in the "Not built or open" column are **not** accepted risks: they are work still owed. The [known-issues register](known-issues.md) tracks open issues and further accepted risks; it does not repeat these, which 08 §4.3 lists.

TODO(docs): residual-risk register reconciled with the known-issues register and the pentest, B99 and B106.
