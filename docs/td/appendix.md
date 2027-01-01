# App. · RCM, ADR index, glossary and configuration reference

> Sources: generated (the RCM from `docs/rcm.yaml`; the configuration reference from `tools/docs/config.ts`, 09 §9.3); `docs/adr/`; the glossary is hand-written. Written at: B105 (the FR/EN glossary; the configuration reference current as the annex); `pnpm docs:gen` refreshes the generated parts. Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## A · Requirements coverage matrix (RCM)

The matrix is [`docs/rcm.yaml`](../rcm.yaml): one row for each line of the brief and of the addendum, with its steps, status and evidence paths. `pnpm rcm-check` checks that each row has a status and that the evidence of a finished row exists.

On 31 Dec 2026 it holds 115 rows, 14 of them addendum rows (`ADD-*`): 9 marked done, 75 in progress, 31 planned. **These statuses lag behind the code** and are not a measure of what is built.

The generated matrix table (`tools/docs/rcm.ts`, design 09 §9.3) is not built yet.

Until it is, the rows and their statuses are read in [`rcm.yaml`](../rcm.yaml).

## B · Architecture decision records

The index, with title, status and step of each record, is [`docs/adr/README.md`](../adr/README.md). Smaller decisions are in the [decisions log](../decisions-log.md). ADR 0002 (environments) is [`docs/adr/0002-environments.md`](../adr/0002-environments.md).

## C · Glossaire / Glossary

| Français                          | English                   | Meaning in CoUSJ                                                                |
| --------------------------------- | ------------------------- | ------------------------------------------------------------------------------- |
| Covoiturage                       | Carpool                   | a passenger joins a trip a driver already makes; no driver is dispatched        |
| Conducteur                        | Driver                    | the member who offers the trip                                                  |
| Passager                          | Passenger                 | the member who asks for a seat                                                  |
| Membre de la communauté USJ       | USJ community member      | student, teacher or general-services staff (PSG)                                |
| Trajet                            | Trip                      | one dated journey between an area and a campus, in one direction                |
| Vers le campus / Depuis le campus | To campus / From campus   | the two directions                                                              |
| Campus                            | Campus                    | a USJ site listed in the database                                               |
| Repère                            | Pin                       | the point a member sets for their area                                          |
| Arrêt                             | Stop                      | a pick-up or drop-off point on a route                                          |
| Détour                            | Detour                    | extra time a stop adds to the driver's route                                    |
| Heure d'arrivée estimée           | ETA                       | estimated time of arrival                                                       |
| Demande de place                  | Ride request              | a passenger's request to join a trip                                            |
| Demande publiée (repère passager) | Passenger pin             | a posted need that drivers can answer with an invitation                        |
| Invitation                        | Invite                    | a driver's offer of a seat to a passenger pin                                   |
| Réservation                       | Booking                   | an accepted seat                                                                |
| Trajet récurrent                  | Series (repeating trip)   | a weekly pattern that creates dated trips                                       |
| Code de prise en charge           | Pick-up code              | the code that confirms a passenger got in                                       |
| Position en direct                | Live location             | the driver's position shared with booked passengers during a trip; never stored |
| Absence (no-show)                 | No-show                   | a person who did not come                                                       |
| Contestation                      | Contest, dispute          | a member's challenge of a recorded event                                        |
| Signalement                       | Report                    | a complaint sent to moderators                                                  |
| Blocage                           | Block                     | a member hides another and stops contact                                        |
| Sanction                          | Sanction                  | warning, suspension or ban                                                      |
| Modérateur / Administrateur       | Moderator / Administrator | the two staff roles of the console                                              |
| Console                           | Console                   | the staff web application                                                       |
| Journal d'audit                   | Audit log                 | the append-only record of sensitive actions                                     |
| Vérifié (✓)                       | Verified                  | earned after one completed ride or drive; not a proof of identity               |
| Mode test                         | Test mode                 | the wallet with fictitious money (switched off)                                 |
| Portefeuille                      | Wallet                    | see above                                                                       |
| Fournisseur d'identité            | Identity provider         | Microsoft Entra ID in production; Keycloak elsewhere                            |
| Sécurité au niveau des lignes     | Row-level security (RLS)  | the database rules that limit which rows a user reads                           |
| Environnement de recette          | Staging                   | the test server with fictitious data                                            |
| Exploitation                      | Operations                | running and maintaining the service                                             |
| Reprise                           | Hand-over                 | STI taking the project over                                                     |

The security terms are in the SD's [Annex H](../sd/annex-h-glossary.md).

## D · Configuration reference (CR)

[`docs/generated/config-reference.md`](../generated/config-reference.md) is generated by `tools/docs/config.ts` (`pnpm docs:gen`). It lists the variable names and comments of every committed `.env.example` file, the database settings `deploy.sh` sets, the compose profiles, the Caddyfile variables and the EAS build profiles. The `app_settings` defaults, the `features.*` ones with their phase among them, are generated apart, in [`docs/generated/settings.md`](../generated/settings.md). Neither file holds the EAS identifiers or each entry's owner and rotation runbook.

The variable-by-variable text of each environment file is its `.env.example`; owners and rotation are in the [runbooks](../runbooks/README.md).
